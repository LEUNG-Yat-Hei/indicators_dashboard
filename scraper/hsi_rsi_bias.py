"""
Calculate RSI(7/14/30), BIAS(60/120) and MACD(12, 26, 9) from daily HSI JSON prices.

BIAS formula:
    BIAS(n) = (Close - MA(n)) / MA(n) × 100

MACD, per the standard EMA definition:
    MACD line = EMA(close, 12) - EMA(close, 26)
    signal    = EMA(MACD line, 9)
    histogram = MACD line - signal
Each EMA is seeded with a simple moving average of the first `period`
observations, then EMA_t = value_t * k + EMA_(t-1) * (1 - k),
where k = 2 / (period + 1).

Usage:
    python scraper/hsi_rsi_bias.py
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
MACD_FAST = 12
MACD_SLOW = 26
MACD_SIGNAL = 9
MACD_METHOD = "EMA(12) - EMA(26); signal = EMA(9) of MACD; histogram = MACD - signal; SMA-seeded EMA"
INDICATORS = {
    "RSI": RSI_PERIODS,
    "BIAS": BIAS_PERIODS,
    "MACD": {"fast": MACD_FAST, "slow": MACD_SLOW, "signal": MACD_SIGNAL},
}
METHODS = {
    "RSI": "Wilder",
    "BIAS": "(Close - MA) / MA * 100",
    "MACD": MACD_METHOD,
}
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


def ema(series: pd.Series, period: int) -> pd.Series:
    """SMA-seeded EMA. Leading gaps stay empty; a later gap is rejected."""
    if period < 1:
        raise ValueError("EMA period must be positive")
    values = series.to_numpy(dtype=float, copy=False)
    out = np.full(len(values), np.nan)
    finite = np.flatnonzero(np.isfinite(values))
    if finite.size < period:
        return pd.Series(out, index=series.index)
    start = int(finite[0])
    if finite.size != len(values) - start:
        raise ValueError("EMA input has a gap after its first finite value")
    seed_at = start + period - 1
    out[seed_at] = values[start:seed_at + 1].mean()
    k = 2.0 / (period + 1)
    one_minus_k = 1.0 - k
    for i in range(seed_at + 1, len(values)):
        out[i] = values[i] * k + out[i - 1] * one_minus_k
    return pd.Series(out, index=series.index)


def macd(close: pd.Series, fast: int = MACD_FAST, slow: int = MACD_SLOW, signal: int = MACD_SIGNAL):
    """Return the MACD line, signal line and histogram."""
    if fast >= slow:
        raise ValueError("MACD fast period must be shorter than the slow period")
    line = ema(close, fast) - ema(close, slow)
    signal_line = ema(line, signal)
    return line, signal_line, line - signal_line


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

    macd_line, macd_signal, macd_hist = macd(df["Close"])
    df["MACD"] = macd_line.round(2)
    df["MACDSignal"] = macd_signal.round(2)
    df["MACDHist"] = macd_hist.round(2)

    df["Close"] = df["Close"].round(2)

    # BIAS120 is the slowest series. MACD's histogram is already defined by then.
    cols = ["Date", "Close"] + [f"RSI{p}" for p in RSI_PERIODS] + [f"BIAS{p}" for p in BIAS_PERIODS]
    cols += ["MACD", "MACDSignal", "MACDHist"]
    out = df[cols].dropna(subset=[f"BIAS{max(BIAS_PERIODS)}", "MACD", "MACDSignal", "MACDHist"]).copy()
    out["Date"] = out["Date"].dt.strftime("%Y-%m-%d")
    records = out.to_dict(orient="records")
    for row in records:
        for key, value in row.items():
            if key == "Date":
                continue
            number = float(value)
            # pandas round can leave a negative zero, which would display as -0.00
            row[key] = 0.0 if number == 0.0 else number

    payload = {
        "meta": {
            "symbol": SYMBOL,
            "indicators": INDICATORS,
            "methods": METHODS,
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