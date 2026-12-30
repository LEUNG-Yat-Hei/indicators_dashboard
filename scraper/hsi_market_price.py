import argparse
import json
import math
import os
import tempfile
from datetime import date
from pathlib import Path

import yfinance as yf


DATA_DIR = Path(__file__).resolve().parent.parent / "data"
DAILY_FILENAME = "hsi_20y_daily.json"
PRICE_COLUMNS = ("Date", "Open", "High", "Low", "Close", "Volume")


def download_and_save(ticker_symbol, filename, period="20y", interval="1d"):
    print(f"Downloading {ticker_symbol} (daily) ...")
    ticker = yf.Ticker(ticker_symbol)
    df = ticker.history(period=period, interval=interval)
    
    # Keep useful columns and make Date a normal column
    df = df[list(PRICE_COLUMNS[1:])].reset_index()
    df["Date"] = df["Date"].dt.strftime("%Y-%m-%d")
    
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    output_path = DATA_DIR / filename
    df.to_json(output_path, orient="records", indent=4)
    print(f"  → Saved {len(df)} rows to {output_path}")
    print(df.tail(3))
    print("-" * 40)
    return df


def _validate_records(records, source):
    if not isinstance(records, list) or not records:
        raise ValueError(f"{source} must contain a non-empty array of price records")
    dates = set()
    for row in records:
        if not isinstance(row, dict) or set(row) != set(PRICE_COLUMNS):
            raise ValueError(f"{source} contains a record with invalid fields")
        value = row["Date"]
        try:
            valid_date = isinstance(value, str) and date.fromisoformat(value).isoformat() == value
        except ValueError:
            valid_date = False
        if not valid_date or value in dates:
            raise ValueError(f"{source} contains an invalid or duplicate date: {value!r}")
        dates.add(value)
        for column in PRICE_COLUMNS[1:]:
            value = row[column]
            if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
                raise ValueError(f"{source} contains an invalid {column} value for {row['Date']}")
        if row["Volume"] < 0:
            raise ValueError(f"{source} contains negative volume for {row['Date']}")


def download_today():
    output_path = DATA_DIR / DAILY_FILENAME
    with output_path.open(encoding="utf-8") as file:
        existing = json.load(file)
    _validate_records(existing, str(output_path))

    latest_date = max(row["Date"] for row in existing)
    history = yf.Ticker("^HSI").history(start=latest_date, interval="1d", raise_errors=True)
    if history.empty:
        raise RuntimeError(f"No HSI price data returned from {latest_date}; existing data was not changed")

    history = history[list(PRICE_COLUMNS[1:])].reset_index()
    history["Date"] = history["Date"].dt.strftime("%Y-%m-%d")
    downloaded = json.loads(history.to_json(orient="records"))
    incomplete_latest = None
    downloaded_dates = [row.get("Date") for row in downloaded]
    try:
        valid_dates = all(
            isinstance(day, str) and date.fromisoformat(day).isoformat() == day
            for day in downloaded_dates
        ) and len(set(downloaded_dates)) == len(downloaded_dates)
    except ValueError:
        valid_dates = False
    if downloaded and valid_dates:
        if any(day < latest_date for day in downloaded_dates):
            raise ValueError("Downloaded HSI data contains a date before the requested start")
        latest_download = max(downloaded, key=lambda row: row["Date"])
        if latest_download.get("Close") is None:
            incomplete_latest = latest_download["Date"]
            downloaded.remove(latest_download)
            print(f"WARNING: HSI close is missing on {incomplete_latest}; using the latest complete observation")
    if downloaded:
        _validate_records(downloaded, "Downloaded HSI data")
    elif incomplete_latest is None:
        raise ValueError("Downloaded HSI data must contain at least one price record")
    if any(row["Date"] < latest_date for row in downloaded):
        raise ValueError("Downloaded HSI data contains a date before the requested start")

    by_date = {row["Date"]: row for row in existing}
    by_date.update({row["Date"]: row for row in downloaded})
    merged = [by_date[day] for day in sorted(by_date)]
    if merged == existing:
        print(f"No HSI price changes since {latest_date}; {output_path} is unchanged")
        return incomplete_latest

    temp_path = None
    try:
        with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=DATA_DIR, delete=False) as file:
            temp_path = Path(file.name)
            os.fchmod(file.fileno(), output_path.stat().st_mode & 0o777)
            json.dump(merged, file, indent=4, allow_nan=False)
            file.write("\n")
        os.replace(temp_path, output_path)
    finally:
        if temp_path is not None:
            temp_path.unlink(missing_ok=True)
    print(f"Updated {output_path} through {merged[-1]['Date']} ({len(merged)} records)")
    return incomplete_latest


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Download HSI daily prices")
    parser.add_argument("--update", action="store_true", help="Update the existing daily JSON instead of downloading full history")
    args = parser.parse_args()
    if args.update:
        incomplete_latest = download_today()
        notice_path = os.environ.get("DASHBOARD_UPDATE_NOTICE")
        if incomplete_latest and notice_path:
            Path(notice_path).write_text(json.dumps({"unavailable_date": incomplete_latest}), encoding="utf-8")
    else:
        download_and_save("^HSI", DAILY_FILENAME)