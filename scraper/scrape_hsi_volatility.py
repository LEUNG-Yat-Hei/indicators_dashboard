"""Download daily HSI Volatility Index history from Yahoo Finance."""

import argparse
import json
import math
import os
import tempfile
from datetime import date, datetime, timezone
from pathlib import Path

import yfinance as yf


DATA_DIR = Path(__file__).resolve().parent.parent / "data"
FILENAME = "hsi_volatility.json"
TICKER = "^HSIL"
SOURCE_URL = "https://finance.yahoo.com/quote/%5EHSIL/"
PRICE_COLUMNS = ("Open", "High", "Low", "Close", "Volume")


def download_history(period="max"):
    history = yf.Ticker(TICKER).history(
        period=period, interval="1d", auto_adjust=False, raise_errors=True
    )
    if history.empty:
        raise RuntimeError(f"No daily history returned for {TICKER}")

    history = history[list(PRICE_COLUMNS)].reset_index()
    history["Date"] = history["Date"].dt.strftime("%Y-%m-%d")
    records = json.loads(history.to_json(orient="records"))
    dates = set()
    for row in records:
        day = row["Date"]
        try:
            valid_date = isinstance(day, str) and date.fromisoformat(day).isoformat() == day
        except ValueError:
            valid_date = False
        if not valid_date or day in dates:
            raise ValueError(f"Invalid or duplicate date in {TICKER} history: {day!r}")
        dates.add(day)
    incomplete_latest = None
    latest_day = max(dates)
    latest_row = next(row for row in records if row["Date"] == latest_day)
    if len(records) > 1 and latest_row["Close"] is None:
        incomplete_latest = latest_day
        records.remove(latest_row)
        print(f"WARNING: {TICKER} close is missing on {latest_day}; using the latest complete observation")
    for row in records:
        day = row["Date"]
        for column in PRICE_COLUMNS:
            value = row[column]
            if (
                isinstance(value, bool)
                or not isinstance(value, (int, float))
                or not math.isfinite(value)
                or (value < 0 if column == "Volume" else value <= 0)
            ):
                raise ValueError(f"Invalid {column} value for {day}: {value!r}")
    return sorted(records, key=lambda row: row["Date"]), incomplete_latest


def write_output(records, outdir, incomplete_latest=None):
    outdir.mkdir(parents=True, exist_ok=True)
    output = outdir / FILENAME
    payload = {
        "meta": {
            "source": "Yahoo Finance",
            "source_url": SOURCE_URL,
            "ticker": TICKER,
            "definition": "HSI Volatility Index, daily OHLC values in index points",
            "frequency": "1d",
            "note": "Yahoo Finance data may be delayed; the latest observation may be provisional.",
            "scraped_at": datetime.now(timezone.utc).isoformat(),
            "data_as_of": records[-1]["Date"],
            "count": len(records),
            "date_range": [records[0]["Date"], records[-1]["Date"]],
            "incomplete_latest_date": incomplete_latest,
        },
        "data": records,
    }
    temp_path = None
    try:
        with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=outdir, delete=False) as file:
            temp_path = Path(file.name)
            os.fchmod(file.fileno(), output.stat().st_mode & 0o777 if output.exists() else 0o644)
            json.dump(payload, file, ensure_ascii=False, indent=1, allow_nan=False)
            file.write("\n")
        os.replace(temp_path, output)
    finally:
        if temp_path is not None:
            temp_path.unlink(missing_ok=True)
    print(f"wrote {output} ({len(records)} rows, {records[0]['Date']} to {records[-1]['Date']})")


def main():
    parser = argparse.ArgumentParser(description="Download Yahoo Finance daily HSI Volatility Index history")
    parser.add_argument("--outdir", type=Path, default=DATA_DIR, help="output directory (default: repository data/)")
    parser.add_argument("--period", default="max", help="yfinance history period (default: max)")
    args = parser.parse_args()
    records, incomplete_latest = download_history(args.period)
    write_output(records, args.outdir, incomplete_latest)


if __name__ == "__main__":
    main()
