"use client";

import { Highcharts } from "@highcharts/react/Stock";
import type { Chart } from "highcharts";
import { useEffect, useState } from "react";
import { formatVisibleRange } from "./chart-range";

export default function VisibleRange({ chart }: { chart: Chart }) {
  const [range, setRange] = useState(() => formatVisibleRange(chart));

  useEffect(() => {
    const removeListener = Highcharts.addEvent(chart.xAxis[0], "afterSetExtremes", () => {
      setRange(formatVisibleRange(chart));
    });
    return () => { removeListener(); };
  }, [chart]);

  return <p className="visible-range">当前显示 <strong>{range}</strong></p>;
}
