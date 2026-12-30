"""HKEX scheduled-session checks for market-data context."""

from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

import exchange_calendars as exchange
import pandas as pd


HONG_KONG = ZoneInfo("Asia/Hong_Kong")


def session_quality(prices, *, now=None, window=5):
    """Compare price observations with the latest completed HKEX sessions."""
    now = datetime.now(HONG_KONG) if now is None else now
    if now.tzinfo is None or now.utcoffset() is None:
        raise ValueError("now must be timezone-aware")
    now = now.astimezone(HONG_KONG)
    observed_dates = {row["Date"] for row in prices}
    first = min(pd.Timestamp(min(observed_dates)).date(), now.date()) - timedelta(days=30)
    last = max(pd.Timestamp(max(observed_dates)).date(), now.date()) + timedelta(days=10)
    calendar = exchange.get_calendar("XHKG", start=first.isoformat(), end=last.isoformat())
    schedule = calendar.schedule
    completion_times = schedule["close"] + pd.Timedelta(minutes=10)
    completed = schedule[completion_times <= pd.Timestamp(now)]
    if len(completed) < window:
        raise ValueError("HKEX calendar does not cover the requested completed-session window")

    recent = completed.tail(window)
    expected = [day.strftime("%Y-%m-%d") for day in recent.index]
    missing = [day for day in expected if day not in observed_dates]
    half_days = {
        day.strftime("%Y-%m-%d") for day in calendar.early_closes
    }
    provisional = [
        day for day in sorted(observed_dates)
        if pd.Timestamp(day) in schedule.index
        and completion_times.loc[pd.Timestamp(day)] > pd.Timestamp(now)
    ]
    return {
        "calendar": calendar,
        "last_completed_session": expected[-1],
        "expected_sessions": expected,
        "missing_sessions": missing,
        "half_day_sessions": [day for day in expected if day in half_days],
        "provisional_price_dates": provisional,
        "latest_session_missing": expected[-1] in missing,
        "calendar_note": (
            "Scheduled HKEX sessions use the exchange_calendars XHKG calendar; "
            "a 10-minute closing-auction buffer is applied. Unscheduled closures "
            "or suspensions may require independent verification."
        ),
    }


def preceding_sessions(calendar, previous_day, current_day):
    """Count scheduled sessions after a previous observation through the current one."""
    current = pd.Timestamp(current_day)
    previous = pd.Timestamp(previous_day)
    if current not in calendar.sessions or previous not in calendar.sessions:
        return None
    return len(calendar.sessions_in_range(previous, current)) - 1
