import json
import tempfile
import unittest
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

from agent.market_context import build_market_context
from agent.session_calendar import session_quality
from scraper.hsi_rsi_bias import INDICATORS, METHODS


TECHNICAL_META = {"symbol": "^HSI", "indicators": INDICATORS, "methods": METHODS}


class MarketContextTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.data = Path(self.temp.name)
        self.prices = [
            {"Date": f"2026-01-0{day}", "Open": 100 + day, "High": 102 + day,
             "Low": 99 + day, "Close": 101 + day, "Volume": 0}
            for day in range(1, 8)
        ]
        self.write("hsi_20y_daily.json", self.prices)
        self.technical = [
            {"Date": row["Date"], "Close": row["Close"], "RSI7": 40 + i,
             "RSI14": 50 + i, "RSI30": 60 + i, "BIAS60": i, "BIAS120": -i,
             "MACD": 1.5, "MACDSignal": 0.5, "MACDHist": 1.0}
            for i, row in enumerate(self.prices)
        ]
        self.wrapped("hsi_indicators.json", self.technical, TECHNICAL_META)
        self.wrapped("hsi_breadth.json", [
            {"Date": "2026-01-02", "Breadth20": 30, "Breadth50": 40, "Breadth200": None},
            {"Date": "2026-01-04", "Breadth20": 35, "Breadth50": 42, "Breadth200": 50},
        ])
        self.wrapped("hsahp.json", [
            {"Date": "2026-01-03", "Close": 130},
            {"Date": "2026-01-06", "Close": 132},
        ])
        self.wrapped("hsi_volatility.json", [
            {"Date": "2026-01-03", "Close": 18},
            {"Date": "2026-01-07", "Close": 25},
            {"Date": "2026-01-08", "Close": 26},
        ], {"ticker": "^HSIL"})

    def write(self, name, payload):
        (self.data / name).write_text(json.dumps(payload), encoding="utf-8")

    def wrapped(self, name, rows, extra=None):
        meta = {"count": len(rows), "date_range": [rows[0]["Date"], rows[-1]["Date"]]}
        meta.update(extra or {})
        self.write(name, {"meta": meta, "data": rows})

    def test_latest_sessions_and_source_freshness(self):
        context = build_market_context(self.data)
        self.assertEqual(context["window"]["start"], "2026-01-03")
        self.assertEqual(context["window"]["baseline_date"], "2026-01-02")
        self.assertEqual(context["window"]["hsi_change_points"], 5)
        daily = context["daily_observations_newest_first"]
        self.assertEqual([row["date"] for row in daily], [f"2026-01-0{day}" for day in range(7, 2, -1)])
        self.assertEqual([row["recency_rank"] for row in daily], [1, 2, 3, 4, 5])
        self.assertIsNone(daily[0]["hsi"]["volume"])
        self.assertIsNone(daily[0]["indicators"]["breadth"])
        technical = daily[0]["indicators"]["technical"]
        self.assertEqual(
            [technical["MACD"], technical["MACDSignal"], technical["MACDHist"]],
            [1.5, 0.5, 1.0],
        )
        self.assertIn("MACD line, signal and histogram", " ".join(context["interpretation_guidance"]))
        self.assertIn("12-period EMA", context["source_context"]["technical"]["definition"])
        breadth = context["source_context"]["breadth"]
        self.assertEqual(breadth["latest_on_or_before_hsi_date"], "2026-01-04")
        self.assertEqual(breadth["age_calendar_days_vs_hsi"], 3)
        self.assertIsNone(breadth["window_change_last_minus_first"])
        volatility = context["source_context"]["volatility"]
        self.assertEqual(volatility["latest_on_or_before_hsi_date"], "2026-01-07")
        self.assertEqual(volatility["window_change_last_minus_first"]["Close"], 7)
        self.assertNotIn("2026-01-08", json.dumps(context))

    def test_non_hsi_dates_and_absent_prior_close(self):
        self.prices.pop(3)
        self.technical.pop(3)
        self.write("hsi_20y_daily.json", self.prices)
        self.wrapped("hsi_indicators.json", self.technical, TECHNICAL_META)
        context = build_market_context(self.data, sessions=6)
        self.assertIsNone(context["window"]["hsi_change_percent"])
        self.assertEqual(context["other_source_dates_in_window"]["breadth"][0]["date"], "2026-01-04")

    def test_rejects_mismatched_indicators_and_invalid_data(self):
        self.technical[-1]["Close"] += 1
        self.wrapped("hsi_indicators.json", self.technical, TECHNICAL_META)
        with self.assertRaisesRegex(ValueError, "close does not match"):
            build_market_context(self.data)
        with self.assertRaisesRegex(ValueError, "positive integer"):
            build_market_context(self.data, sessions=0)

    def test_discloses_missing_session_and_does_not_label_multisession_move_daily(self):
        days = ["2026-12-22", "2026-12-23", "2026-12-24", "2026-12-28", "2026-12-30"]
        prices = [
            {"Date": day, "Open": 100 + i, "High": 102 + i, "Low": 99 + i, "Close": 101 + i, "Volume": 1}
            for i, day in enumerate(days)
        ]
        technical = [
            {"Date": row["Date"], "Close": row["Close"], "RSI7": 50, "RSI14": 50,
             "RSI30": 50, "BIAS60": 0, "BIAS120": 0,
             "MACD": 1.5, "MACDSignal": 0.5, "MACDHist": 1.0}
            for row in prices
        ]
        self.write("hsi_20y_daily.json", prices)
        self.wrapped("hsi_indicators.json", technical, TECHNICAL_META)
        now = datetime(2026, 12, 30, 10, 30, tzinfo=ZoneInfo("Asia/Hong_Kong"))
        context = build_market_context(self.data, now=now)
        self.assertEqual(context["missing_sessions"], ["2026-12-29"])
        self.assertEqual(context["session_quality"]["last_completed_session"], "2026-12-29")
        self.assertTrue(context["session_quality"]["latest_session_missing"])
        self.assertIn("2026-12-24", context["session_quality"]["half_day_sessions"])
        self.assertIn("2026-12-30", context["session_quality"]["provisional_price_dates"])
        hsi = context["daily_observations_newest_first"][0]["hsi"]
        self.assertIsNone(hsi["previous_close"])
        self.assertIsNone(hsi["change_points"])
        self.assertEqual(hsi["multi_session_change"]["baseline_date"], "2026-12-28")
        self.assertEqual(hsi["multi_session_change"]["baseline_close"], prices[-2]["Close"])
        self.assertEqual(hsi["multi_session_change"]["scheduled_sessions"], 2)

        self.write("hsi_20y_daily.json", prices[:-1])
        self.wrapped("hsi_indicators.json", technical[:-1], TECHNICAL_META)
        stale = build_market_context(self.data, sessions=4, now=now)
        self.assertEqual(stale["missing_sessions"], ["2026-12-29"])
        self.assertEqual(stale["session_quality"]["provisional_price_dates"], [])

    def test_half_day_remains_provisional_until_closing_auction_finishes(self):
        prices = [{"Date": "2026-12-24"}]
        zone = ZoneInfo("Asia/Hong_Kong")
        before = session_quality(prices, now=datetime(2026, 12, 24, 12, 5, tzinfo=zone))
        after = session_quality(prices, now=datetime(2026, 12, 24, 12, 10, tzinfo=zone))
        self.assertEqual(before["last_completed_session"], "2026-12-23")
        self.assertEqual(before["provisional_price_dates"], ["2026-12-24"])
        self.assertEqual(after["last_completed_session"], "2026-12-24")
        self.assertIn("2026-12-24", after["half_day_sessions"])


if __name__ == "__main__":
    unittest.main()
