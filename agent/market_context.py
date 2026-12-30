"""Prepare recent market observations for an AI analysis prompt."""

import json
import math
from datetime import date, datetime
from pathlib import Path
from zoneinfo import ZoneInfo

from agent.session_calendar import preceding_sessions, session_quality
from scraper.hsi_rsi_bias import INDICATORS, METHODS


DATA_DIR = Path(__file__).resolve().parent.parent / "data"

SOURCES = {
    "technical": {
        "filename": "hsi_indicators.json",
        "fields": ("RSI7", "RSI14", "RSI30", "BIAS60", "BIAS120", "MACD", "MACDSignal", "MACDHist"),
        "definition": "Wilder RSI (7, 14, 30 periods); BIAS (60, 120 periods) = (close - simple moving average) / simple moving average × 100. MACD line = 12-period EMA of the close minus the 26-period EMA; signal = 9-period EMA of the MACD line; histogram = MACD line minus signal. Each EMA is seeded with a simple moving average and then uses multiplier 2 / (period + 1).",
        "units": "RSI: index points; BIAS: percent; BIAS changes: percentage points; MACD, signal and histogram: index points",
    },
    "breadth": {
        "filename": "hsi_breadth.json",
        "fields": ("Breadth20", "Breadth50", "Breadth200"),
        "definition": "Percentage of HSI constituents closing above their 20-, 50- and 200-day weighted moving averages.",
        "units": "percent; changes in percentage points",
    },
    "ah_premium": {
        "filename": "hsahp.json",
        "fields": ("Close",),
        "definition": "Hang Seng Stock Connect China AH Premium Index; 100 represents parity between A and H shares.",
        "units": "index points",
    },
    "volatility": {
        "filename": "hsi_volatility.json",
        "fields": ("Close",),
        "definition": "HSI Volatility Index (^HSIL), measuring expected HSI volatility over approximately 30 days.",
        "units": "index points",
    },
}


def _read_rows(path, wrapped=False):
    with path.open(encoding="utf-8") as file:
        payload = json.load(file)
    if wrapped:
        if not isinstance(payload, dict) or not isinstance(payload.get("meta"), dict):
            raise ValueError(f"{path.name}: expected metadata and data")
        metadata = payload["meta"]
        rows = payload.get("data")
    else:
        metadata = {}
        rows = payload
    if not isinstance(rows, list) or not rows:
        raise ValueError(f"{path.name}: expected non-empty data")
    seen = set()
    for row in rows:
        if not isinstance(row, dict):
            raise ValueError(f"{path.name}: invalid record")
        value = row.get("Date")
        try:
            valid = isinstance(value, str) and date.fromisoformat(value).isoformat() == value
        except ValueError:
            valid = False
        if not valid or value in seen:
            raise ValueError(f"{path.name}: invalid or duplicate date {value!r}")
        seen.add(value)
    rows = sorted(rows, key=lambda row: row["Date"])
    if wrapped:
        if metadata.get("count") != len(rows) or metadata.get("date_range") != [rows[0]["Date"], rows[-1]["Date"]]:
            raise ValueError(f"{path.name}: metadata does not match data")
        if "data_as_of" in metadata and metadata["data_as_of"] != rows[-1]["Date"]:
            raise ValueError(f"{path.name}: data_as_of does not match data")
    return rows, metadata


def _number(row, field, source, *, allow_null=False, minimum=None, maximum=None):
    if field not in row:
        raise ValueError(f"{source}: missing {field} on {row['Date']}")
    value = row[field]
    if value is None and allow_null:
        return None
    if (isinstance(value, bool) or not isinstance(value, (int, float))
            or not math.isfinite(value) or (minimum is not None and value < minimum)
            or (maximum is not None and value > maximum)):
        raise ValueError(f"{source}: invalid {field} on {row['Date']}")
    return value


def _source_values(row, source, fields):
    result = {}
    for field in fields:
        is_breadth = source == "breadth"
        is_rsi = field.startswith("RSI")
        value = _number(row, field, source, allow_null=is_breadth,
                        minimum=0 if is_breadth or is_rsi else None,
                        maximum=100 if is_breadth or is_rsi else None)
        if field == "Close" and value <= 0:
            raise ValueError(f"{source}: invalid Close on {row['Date']}")
        result[field] = value
    return result


def build_market_context(data_dir=DATA_DIR, sessions=5, *, now=None):
    """Return a JSON-ready context ending at the latest HSI trading date."""
    if isinstance(sessions, bool) or not isinstance(sessions, int) or sessions < 1:
        raise ValueError("sessions must be a positive integer")
    data_dir = Path(data_dir)
    prices, _ = _read_rows(data_dir / "hsi_20y_daily.json")
    if len(prices) < sessions:
        raise ValueError(f"Need at least {sessions} HSI price observations")
    for row in prices:
        for field in ("Open", "High", "Low", "Close"):
            if _number(row, field, "HSI prices") <= 0:
                raise ValueError(f"HSI prices: invalid {field} on {row['Date']}")
        _number(row, "Volume", "HSI prices", minimum=0)

    generated_at = datetime.now(ZoneInfo("Asia/Hong_Kong")) if now is None else now
    quality = session_quality(prices, now=generated_at)
    calendar = quality.pop("calendar")
    selected = prices[-sessions:]
    first_date, as_of = selected[0]["Date"], selected[-1]["Date"]
    prices_by_date = {row["Date"]: row for row in prices}
    last_completed = quality["last_completed_session"]
    window_end = min(as_of, last_completed)
    if first_date <= window_end:
        window_sessions = calendar.sessions_in_range(first_date, window_end)
        missing_sessions = [
            day.strftime("%Y-%m-%d") for day in window_sessions
            if day.strftime("%Y-%m-%d") not in prices_by_date
        ]
    else:
        missing_sessions = []
    missing_sessions = sorted(set(missing_sessions) | set(quality["missing_sessions"]))
    previous_by_date = {row["Date"]: prices[index - 1] if index else None for index, row in enumerate(prices)}
    details = {}
    aligned = {}
    for name, config in SOURCES.items():
        rows, metadata = _read_rows(data_dir / config["filename"], wrapped=True)
        if name == "technical" and (
            metadata.get("symbol") != "^HSI"
            or metadata.get("indicators") != INDICATORS
            or metadata.get("methods") != METHODS
        ):
            raise ValueError("technical: unexpected indicator definitions")
        if name == "volatility" and metadata.get("ticker") != "^HSIL":
            raise ValueError("volatility: unexpected ticker")
        eligible = [row for row in rows if row["Date"] <= as_of]
        for row in eligible:
            _source_values(row, name, config["fields"])
            if name == "technical":
                close = _number(row, "Close", name)
                price = prices_by_date.get(row["Date"])
                if price is None or abs(close - price["Close"]) > 0.00501:
                    raise ValueError(f"technical: close does not match HSI prices on {row['Date']}")
        in_window = [row for row in eligible if first_date <= row["Date"] <= as_of]
        aligned[name] = {row["Date"]: _source_values(row, name, config["fields"]) for row in in_window}
        latest = eligible[-1] if eligible else None
        first = in_window[0] if in_window else None
        latest_values = _source_values(latest, name, config["fields"]) if latest else None
        first_values = _source_values(first, name, config["fields"]) if first else None
        changes = None
        if first_values is not None and latest_values is not None and len(in_window) >= 2:
            changes = {
                field: round(latest_values[field] - first_values[field], 4)
                if latest_values[field] is not None and first_values[field] is not None else None
                for field in config["fields"]
            }
        details[name] = {
            "source_file": config["filename"],
            "source": metadata.get("source", "Calculated from HSI daily prices"),
            "source_url": metadata.get("source_url"),
            "definition": config["definition"],
            "units": config["units"],
            "latest_on_or_before_hsi_date": latest["Date"] if latest else None,
            "age_calendar_days_vs_hsi": (date.fromisoformat(as_of) - date.fromisoformat(latest["Date"])).days if latest else None,
            "latest_values": latest_values,
            "window_first_date": first["Date"] if first else None,
            "window_last_date": in_window[-1]["Date"] if in_window else None,
            "window_change_last_minus_first": changes,
        }

    daily = []
    for row in reversed(selected):
        previous = previous_by_date[row["Date"]]
        elapsed_sessions = preceding_sessions(calendar, previous["Date"], row["Date"]) if previous else None
        single_session = elapsed_sessions == 1
        multi_session_change = None
        if previous and elapsed_sessions is not None and elapsed_sessions > 1:
            multi_session_change = {
                "baseline_date": previous["Date"],
                "baseline_close": previous["Close"],
                "scheduled_sessions": elapsed_sessions,
                "change_points": round(row["Close"] - previous["Close"], 4),
                "change_percent": round((row["Close"] / previous["Close"] - 1) * 100, 4),
            }
        daily.append({
            "date": row["Date"],
            "recency_rank": len(daily) + 1,
            "hsi": {
                "open": row["Open"], "high": row["High"], "low": row["Low"], "close": row["Close"],
                "volume": row["Volume"] if row["Volume"] != 0 else None,
                "previous_close": previous["Close"] if single_session else None,
                "change_points": round(row["Close"] - previous["Close"], 4) if single_session else None,
                "change_percent": round((row["Close"] / previous["Close"] - 1) * 100, 4) if single_session else None,
                "multi_session_change": multi_session_change,
            },
            "indicators": {name: values.get(row["Date"]) for name, values in aligned.items()},
        })

    baseline = previous_by_date[first_date]
    generated_at = generated_at.astimezone(ZoneInfo("Asia/Hong_Kong"))
    return {
        "generated_at_hong_kong": generated_at.isoformat(),
        "as_of_hsi_date": as_of,
        "hsi_age_calendar_days_vs_hong_kong_today": (generated_at.date() - date.fromisoformat(as_of)).days,
        "window": {
            "definition": "Most recent HSI trading sessions, inclusive; newest daily observation first.",
            "trading_sessions": sessions, "start": first_date, "end": as_of,
            "baseline_date": baseline["Date"] if baseline else None,
            "hsi_change_points": round(selected[-1]["Close"] - baseline["Close"], 4) if baseline else None,
            "hsi_change_percent": round((selected[-1]["Close"] / baseline["Close"] - 1) * 100, 4) if baseline else None,
            "hsi_high": max(row["High"] for row in selected),
            "hsi_low": min(row["Low"] for row in selected),
        },
        "missing_sessions": missing_sessions,
        "session_quality": quality,
        "interpretation_guidance": [
            "Give the latest HSI session more emphasis, followed by earlier sessions and the overall window; no numerical weighting or rating is defined.",
            "A source is current only when its latest date matches the HSI date. Never treat stale data as today's reading.",
            "Null indicates missing data; zero source volume is treated as unavailable. Do not infer missing values or forward-fill.",
            "Missing scheduled sessions are disclosed; multi-session changes are not daily changes. Scheduled calendars may not reflect unscheduled closures.",
            "Indicators calculated from a price series with missing sessions may be distorted; verify the underlying history before using them.",
            "Values may be delayed or provisional; describe the observation date and do not claim the market has closed.",
            "Use the supplied values and units; distinguish percentage changes from percentage-point changes. Do not invent causes or trading recommendations.",
            "MACD line, signal and histogram are index points from the supplied 12/26/9 EMA definition. A positive histogram means the MACD line is above its signal; a negative histogram means it is below. Describe that position only. It is not a trading signal, and no alert threshold is defined; do not invent one.",
        ],
        "source_context": details,
        "daily_observations_newest_first": daily,
        "other_source_dates_in_window": {
            name: [{"date": day, "values": values} for day, values in sorted(observations.items()) if day not in {row["Date"] for row in selected}]
            for name, observations in aligned.items()
        },
    }
