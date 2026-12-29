# 市場觀察

The dashboard charts historical Hang Seng Index daily closing prices and
summarizes the latest daily OHLCV data from
[`../data/hsi_20y_daily.json`](../data/hsi_20y_daily.json), not live market data. The aligned lower
chart overlays 7-, 14-, and 30-period Wilder RSI from
[`../data/hsi_indicators.json`](../data/hsi_indicators.json) on the same 0–100 scale.
A separate pane shows BIAS 60 and 120 as percentages on an auto-scaled axis;
all panes share the same timeline. Missing indicator dates are shown as gaps.
The RSI 20, 30, 50, 70 and 80 levels and BIAS 0% are reference levels, not trading
signals. Use the indicator period checkboxes above the chart to show or hide
each series independently. The server reads both files on every request and
checks the indicator's dates and rounded closes against the price data. Keep both files in the repository's `data/` directory
and run the frontend process with `frontend/` as its working directory,
including when deploying.

A separate two-pane chart compares HSI daily closes with the HSI Volatility
Index (VHSI, Yahoo Finance ticker `^HSIL`) from
[`../data/hsi_volatility.json`](../data/hsi_volatility.json). The index reflects
expected volatility over approximately 30 days. Both panes share a date axis,
range selector, navigator and tooltip, while their vertical axes scale
independently. Missing dates are gaps, not forward-filled. The two datasets
may have different coverage and latest dates; Yahoo data may be delayed and
the latest daily observation may be provisional. The VHSI pane marks 18 and
below in red and 25 and above in green. These are reference levels, not trading
signals.

A separate section beneath the technical chart displays the Hang Seng Stock
Connect China AH Premium Index (HSAHP) from [`../data/hsahp.json`](../data/hsahp.json), supplied by
[Hang Seng Indexes](https://www.hsi.com.hk/en-hk/indexes/all-indexes/).
The index is in points: 100 is parity; values above or below 100 indicate an
A-share premium or discount relative to H shares. Its coverage and latest
date are shown separately. Observations on dates absent from the HSI file
are retained; missing AH observations on HSI trading dates are gaps, not
forward-filled values. Its chart has its own range selector, navigator,
tooltip and visible-range readout; it does not share the HSI chart's range.
Its background marks values below 100 in red, 100–120 in light red,
150–160 in light green and above 160 in green; 120–150 is unshaded.
These are illustrative observation ranges, not official trading thresholds
or buy/sell signals. Keep the AH JSON in `data/`.

The market breadth panel above the main chart reads
[`../data/hsi_breadth.json`](../data/hsi_breadth.json) on each request. It displays the
latest available percentages and historical series for HSI constituents
closing above their 20-, 50-, and 200-day weighted moving averages (WMA), as
provided by [F10](https://f10.org/index/hsi/). Its observation date and
coverage are independent of the price and indicator files; missing breadth
values appear as gaps. These historical figures are not live quotes or
trading signals. Keep this JSON file in `data/` as well.

The latest-indicator tiles show the most recent 60 observations as sparklines
(missing values break the line). Breadth and RSI are compared with 50, while
BIAS is compared with 0%; the breadth differences are in percentage points,
RSI differences in index points, and BIAS differences in percentage points.
Breadth and RSI bars use a fixed 0–100 scale; the BIAS bar uses a symmetric
scale based on the largest absolute BIAS(120) value in those observations,
with a minimum extent of 1%. These levels are visual references, not
trading signals. Tile dates may differ from one another.

The breadth chart shows a fixed 0–100% axis and a 50% reference line. Its
visible range, one-month and reset controls are independent of the price chart; the
latest-indicator tiles always show the most recent available data even when
the breadth chart is zoomed to an earlier period.

Price and indicator lines automatically become thicker for shorter visible ranges,
including ranges selected with the navigator or chart zoom; the AH line follows
the same range-based thickness. Both charts open at one year and display the
current visible date range, with a one-month option on each chart. The
one-month ranges end at the latest date in the respective dataset. Shaded indicator panes
mark the period before indicator data begins. A zero value in the source
volume field is not displayed.

The chart uses [Highcharts Stock](https://www.highcharts.com/products/stock/)
and its React integration. Production and commercial use require an
appropriate [Highcharts license](https://www.highcharts.com/license).

## Getting started

From `frontend/`, run:

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) or
[http://127.0.0.1:3000](http://127.0.0.1:3000).

Run `npm run lint` and `npm run build` from `frontend/` to check the application.
On Node.js 22.18 or later, run
`node --test app/price-data.test.mjs app/breadth-data.test.mjs app/hsahp-data.test.mjs app/volatility-data.test.mjs app/kpi-math.test.mjs app/chart-range.test.mjs`
to check data validation, date alignment and KPI calculations.
