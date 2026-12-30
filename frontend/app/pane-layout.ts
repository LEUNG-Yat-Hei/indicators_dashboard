/** Opens a pixel gap between the RSI and MACD panes for the RSI definition.
 *  Pane ratios stay 36 / 18 / 22 / 18. The gap replaces the old 2% spacer.
 */

export const technicalMargins = { top: 12, bottom: 46 };

export function technicalPaneLayout(basis: number, slotHeight: number) {
  const plot = Math.max(240, basis - technicalMargins.top - technicalMargins.bottom);
  const reserved = Math.max(72, slotHeight) + 8;
  const extra = Math.max(0, reserved - plot * 0.02);
  const chartHeight = Math.round(basis + extra);
  const plot2 = chartHeight - technicalMargins.top - technicalMargins.bottom;
  const percent = (pixels: number) => `${(pixels / plot2) * 100}%`;
  const macdTop = 0.56 * plot + reserved;
  const biasTop = macdTop + 0.24 * plot;
  return {
    chartHeight,
    marginTop: technicalMargins.top,
    marginBottom: technicalMargins.bottom,
    price: { top: percent(0), height: percent(0.36 * plot) },
    rsi: { top: percent(0.38 * plot), height: percent(0.18 * plot) },
    macd: { top: percent(macdTop), height: percent(0.22 * plot) },
    bias: { top: percent(biasTop), height: percent(0.18 * plot) },
  };
}
