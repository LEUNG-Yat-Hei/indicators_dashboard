"""
Calculate RSI(7/14/30) and BIAS(60/120) from daily HSI JSON prices.

BIAS formula:
    BIAS(n) = (Close - MA(n)) / MA(n) × 100

Usage:
    python scraper/hsi_rsi.py
"""

import json
import math
from datetime import date, datetime
from pathlib import Path

import numpy as np
import pandas as pd

DATA_DIR = Path(__file__).resolve().parent.parent / "data"
INPUT_JSON = DATA_DIR / "hsi_20y_daily.json"
OUTPUT_JSON = DATA_DIR / "hsi_indicators.json"
RSI_PERIODS = [7, 14, 30]
BIAS_PERIODS = [60, 120]
SYMBOL = "^HSI"


def wilder_rsi(close: pd.Series, period: int) -> pd.Series:
    """RSI using Wilder's original smoothing."""
    delta = close.diff()
    gain = delta.clip(lower=0)
    loss = (-delta).clip(lower=0)

    avg_gain = pd.Series(np.nan, index=close.index)
    avg_loss = pd.Series(np.nan, index=close.index)

    avg_gain.iloc[period] = gain.iloc[1 : period + 1].mean()
    avg_loss.iloc[period] = loss.iloc[1 : period + 1].mean()

    for i in range(period + 1, len(close)):
        avg_gain.iloc[i] = (avg_gain.iloc[i - 1] * (period - 1) + gain.iloc[i]) / period
        avg_loss.iloc[i] = (avg_loss.iloc[i - 1] * (period - 1) + loss.iloc[i]) / period

    rs = avg_gain / avg_loss
    rsi = 100 - (100 / (1 + rs))
    return rsi.where(avg_loss != 0, 100)


def bias(close: pd.Series, period: int) -> pd.Series:
    """BIAS = (Close - MA) / MA × 100"""
    ma = close.rolling(window=period, min_periods=period).mean()
    return (close - ma) / ma * 100


def load_prices(path: Path) -> pd.DataFrame:
    with path.open(encoding="utf-8") as file:
        records = json.load(file)
    if not isinstance(records, list) or not records:
        raise ValueError(f"{path} must contain a non-empty array of daily price records")

    dates = set()
    for row in records:
        if not isinstance(row, dict):
            raise ValueError(f"{path} contains an invalid daily price record")
        value = row.get("Date")
        try:
            valid_date = isinstance(value, str) and date.fromisoformat(value).isoformat() == value
        except ValueError:
            valid_date = False
        if not valid_date or value in dates:
            raise ValueError(f"{path} contains an invalid or duplicate date: {value!r}")
        dates.add(value)
        close = row.get("Close")
        if isinstance(close, bool) or not isinstance(close, (int, float)) or not math.isfinite(close) or close <= 0:
            raise ValueError(f"{path} contains an invalid Close value for {value}")

    if len(records) < max(BIAS_PERIODS):
        raise ValueError(f"{path} must contain at least {max(BIAS_PERIODS)} daily price records")
    df = pd.DataFrame.from_records(records, columns=["Date", "Close"])
    df["Date"] = pd.to_datetime(df["Date"])
    return df.sort_values("Date").reset_index(drop=True)


def main():
    df = load_prices(INPUT_JSON)

    # RSI
    for p in RSI_PERIODS:
        df[f"RSI{p}"] = wilder_rsi(df["Close"], p).round(2)

    # BIAS
    for p in BIAS_PERIODS:
        df[f"BIAS{p}"] = bias(df["Close"], p).round(2)

    df["Close"] = df["Close"].round(2)

    # Keep rows where the longest indicator (BIAS120) is available
    cols = ["Date", "Close"] + [f"RSI{p}" for p in RSI_PERIODS] + [f"BIAS{p}" for p in BIAS_PERIODS]
    out = df[cols].dropna(subset=[f"BIAS{max(BIAS_PERIODS)}"]).copy()
    out["Date"] = out["Date"].dt.strftime("%Y-%m-%d")
    records = out.to_dict(orient="records")

    payload = {
        "meta": {
            "symbol": SYMBOL,
            "indicators": {
                "RSI": RSI_PERIODS,
                "BIAS": BIAS_PERIODS,
            },
            "methods": {
                "RSI": "Wilder",
                "BIAS": "(Close - MA) / MA * 100",
            },
            "generated_at": datetime.now().isoformat(timespec="seconds"),
            "count": len(records),
            "date_range": [records[0]["Date"], records[-1]["Date"]],
        },
        "data": records,
    }

    OUTPUT_JSON.write_text(json.dumps(payload, indent=2, allow_nan=False), encoding="utf-8")

    print(f"Wrote {OUTPUT_JSON}  ({len(records)} rows)")
    print(f"Range: {records[0]['Date']} → {records[-1]['Date']}")
    print()
    print(out.tail().to_string(index=False))


if __name__ == "__main__":
    main()