import json
import tempfile
import unittest
from pathlib import Path

from agent.market_context import build_market_context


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
             "RSI14": 50 + i, "RSI30": 60 + i, "BIAS60": i, "BIAS120": -i}
            for i, row in enumerate(self.prices)
        ]
        self.wrapped("hsi_indicators.json", self.technical, {
            "symbol": "^HSI", "indicators": {"RSI": [7, 14, 30], "BIAS": [60, 120]},
            "methods": {"RSI": "Wilder", "BIAS": "(Close - MA) / MA * 100"},
        })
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
        self.wrapped("hsi_indicators.json", self.technical, {
            "symbol": "^HSI", "indicators": {"RSI": [7, 14, 30], "BIAS": [60, 120]},
            "methods": {"RSI": "Wilder", "BIAS": "(Close - MA) / MA * 100"},
        })
        context = build_market_context(self.data, sessions=6)
        self.assertIsNone(context["window"]["hsi_change_percent"])
        self.assertEqual(context["other_source_dates_in_window"]["breadth"][0]["date"], "2026-01-04")

    def test_rejects_mismatched_indicators_and_invalid_data(self):
        self.technical[-1]["Close"] += 1
        self.wrapped("hsi_indicators.json", self.technical, {
            "symbol": "^HSI", "indicators": {"RSI": [7, 14, 30], "BIAS": [60, 120]},
            "methods": {"RSI": "Wilder", "BIAS": "(Close - MA) / MA * 100"},
        })
        with self.assertRaisesRegex(ValueError, "close does not match"):
            build_market_context(self.data)
        with self.assertRaisesRegex(ValueError, "positive integer"):
            build_market_context(self.data, sessions=0)


if __name__ == "__main__":
    unittest.main()
