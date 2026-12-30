"""Validate saved dashboard datasets before using them as fallbacks."""

import json
import math
from datetime import date

from scraper.hsi_rsi_bias import INDICATORS, METHODS


FILES = {
    "price": "hsi_20y_daily.json",
    "technical": "hsi_indicators.json",
    "breadth": "hsi_breadth.json",
    "ah_premium": "hsahp.json",
    "volatility": "hsi_volatility.json",
}


def _number(value, minimum=None, maximum=None, positive=False):
    return (
        not isinstance(value, bool)
        and isinstance(value, (int, float))
        and math.isfinite(value)
        and (minimum is None or value >= minimum)
        and (maximum is None or value <= maximum)
        and (not positive or value > 0)
    )


def validate_dataset(key, content, prices=None):
    payload = json.loads(content)
    metadata = {} if key == "price" else payload.get("meta") if isinstance(payload, dict) else None
    rows = payload if key == "price" else payload.get("data") if isinstance(payload, dict) else None
    if not isinstance(metadata, dict) or not isinstance(rows, list) or not rows:
        raise ValueError(f"{FILES[key]} has invalid metadata or no records")

    dates = set()
    for row in rows:
        if not isinstance(row, dict):
            raise ValueError(f"{FILES[key]} contains an invalid row")
        day = row.get("Date")
        try:
            valid_date = isinstance(day, str) and date.fromisoformat(day).isoformat() == day
        except ValueError:
            valid_date = False
        if not valid_date or day in dates:
            raise ValueError(f"{FILES[key]} contains an invalid or duplicate date")
        dates.add(day)
        if key in ("price", "volatility"):
            for field in ("Open", "High", "Low", "Close"):
                if not _number(row.get(field), positive=True):
                    raise ValueError(f"{FILES[key]} contains invalid {field} on {day}")
            if not _number(row.get("Volume"), minimum=0):
                raise ValueError(f"{FILES[key]} contains invalid Volume on {day}")
        elif key == "breadth":
            for field in ("Breadth20", "Breadth50", "Breadth200"):
                if field not in row or (row[field] is not None and not _number(row[field], 0, 100)):
                    raise ValueError(f"{FILES[key]} contains invalid {field} on {day}")
        elif key == "ah_premium":
            if not _number(row.get("Close"), positive=True):
                raise ValueError(f"{FILES[key]} contains invalid Close on {day}")
        else:
            if not _number(row.get("Close"), positive=True):
                raise ValueError(f"{FILES[key]} contains invalid Close on {day}")
            for field in ("RSI7", "RSI14", "RSI30"):
                if not _number(row.get(field), 0, 100):
                    raise ValueError(f"{FILES[key]} contains invalid {field} on {day}")
            for field in ("BIAS60", "BIAS120", "MACD", "MACDSignal", "MACDHist"):
                if not _number(row.get(field)):
                    raise ValueError(f"{FILES[key]} contains invalid {field} on {day}")
            if prices is not None and (day not in prices or abs(prices[day] - row["Close"]) > 0.00501):
                raise ValueError(f"{FILES[key]} does not match the price data on {day}")

    first, last = min(dates), max(dates)
    if key != "price":
        if metadata.get("count") != len(rows) or metadata.get("date_range") != [first, last]:
            raise ValueError(f"{FILES[key]} metadata does not match its records")
        if key != "technical" and metadata.get("data_as_of") != last:
            raise ValueError(f"{FILES[key]} has an invalid data_as_of")
    if key == "technical" and (
        metadata.get("symbol") != "^HSI"
        or metadata.get("indicators") != INDICATORS
        or metadata.get("methods") != METHODS
    ):
        raise ValueError("Unexpected indicator definitions")
    if key == "breadth" and (
        metadata.get("source_url") != "https://f10.org/index/hsi/"
        or metadata.get("definition") != "% of HSI constituents closing above 20/50/200-day WMA"
    ):
        raise ValueError("Unexpected breadth source")
    if key == "ah_premium" and metadata.get("source_url") != "https://www.hsi.com.hk/en-hk/indexes/all-indexes/":
        raise ValueError("Unexpected AH premium source")
    if key == "volatility" and (
        metadata.get("ticker") != "^HSIL"
        or metadata.get("source_url") != "https://finance.yahoo.com/quote/%5EHSIL/"
    ):
        raise ValueError("Unexpected volatility source")
    if key in ("breadth", "ah_premium", "volatility") and metadata.get("incomplete_latest_date") is not None:
        incomplete = metadata["incomplete_latest_date"]
        try:
            valid_incomplete = (
                isinstance(incomplete, str)
                and date.fromisoformat(incomplete).isoformat() == incomplete
                and incomplete > last
            )
        except ValueError:
            valid_incomplete = False
        if not valid_incomplete:
            raise ValueError(f"{FILES[key]} has an invalid incomplete observation date")
    return last, rows, metadata
