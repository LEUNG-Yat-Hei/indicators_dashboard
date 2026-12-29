---
name: market-dashboard
description: Guide product, design, data, and implementation decisions for the Chinese-language professional stock market and technical-indicator dashboard. Use when building or changing dashboard features, visualizations, market data, or user-facing copy.
---

# Market dashboard product direction

## Purpose and audience

Build a professional stock market dashboard that gives asset managers and financial analysts a clear overview of market conditions through market data and technical indicators. Support efficient analysis and comparison, not trading advice or guarantees about future performance.

## Working principles

- Present user-facing content in Chinese, using consistent financial terminology. Preserve established terminology and the existing Chinese writing convention; do not assume a particular region or translation without a project decision.
- Favor a restrained, professional financial interface with clear hierarchy, readable charts and tables, appropriate information density, and responsive layouts. Make important market context and indicator values easy to scan and compare.
- Label instruments, indicators, parameters, units, periods, and chart axes clearly. Show data source, observation time, frequency, and freshness when available; distinguish historical, delayed, and live data accurately.
- Use clear visual encodings and accessible contrast. Do not rely on color alone to communicate gains, losses, or signals; use labels or other cues and keep keyboard access in mind.
- Preserve numerical accuracy. Make indicator calculation methods and input periods clear, handle insufficient or missing data explicitly, and do not invent values, sources, signals, or unsupported conclusions.
- Describe indicators as analytical tools, not definitive buy/sell recommendations. Avoid implying that historical performance predicts future results.
- Follow existing project conventions and the user's current request. Do not add indicators, features, or dependencies solely because this skill mentions them.

## Current data context

The repository includes historical Hang Seng Index and S&P 500 CSV datasets, including monthly OHLCV files such as `hsi_20y_monthly.csv`. Treat these as historical data, not a live feed. Inspect the relevant data and implementation before making assumptions about coverage, calculations, or availability.

## Extending this skill

Update this document as product requirements and features are agreed. Keep the product direction durable, distinguish implemented capabilities from future ideas, and avoid treating examples as commitments.
