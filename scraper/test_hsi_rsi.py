import json
import math
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import pandas as pd

from scraper import hsi_rsi_bias as hsi_rsi


class IndicatorJsonTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp_dir.cleanup)
        self.data_dir = Path(self.temp_dir.name)
        self.input_path = self.data_dir / "hsi_20y_daily.json"
        self.output_path = self.data_dir / "hsi_indicators.json"
        for name, value in (("INPUT_JSON", self.input_path), ("OUTPUT_JSON", self.output_path)):
            patcher = patch.object(hsi_rsi, name, value)
            patcher.start()
            self.addCleanup(patcher.stop)

    def write_prices(self, records):
        self.input_path.write_text(json.dumps(records), encoding="utf-8")

    def test_reads_json_sorts_dates_and_writes_expected_indicators(self):
        dates = pd.date_range("2025-01-01", periods=121)
        prices = [{"Date": day.strftime("%Y-%m-%d"), "Close": 100 + i} for i, day in enumerate(dates)]
        self.write_prices(list(reversed(prices)))

        original_cwd = Path.cwd()
        try:
            os.chdir(self.data_dir)
            hsi_rsi.main()
        finally:
            os.chdir(original_cwd)

        payload = json.loads(self.output_path.read_text(encoding="utf-8"))
        self.assertEqual(payload["meta"]["count"], 2)
        self.assertEqual(payload["meta"]["date_range"], [prices[119]["Date"], prices[120]["Date"]])
        self.assertEqual(payload["meta"]["indicators"], hsi_rsi.INDICATORS)
        self.assertEqual(payload["meta"]["methods"], hsi_rsi.METHODS)
        close = pd.Series([float(100 + i) for i in range(121)])
        line, signal, hist = hsi_rsi.macd(close)
        row = payload["data"][0]
        self.assertEqual(list(row), [
            "Date", "Close", "RSI7", "RSI14", "RSI30", "BIAS60", "BIAS120", "MACD", "MACDSignal", "MACDHist",
        ])
        self.assertEqual({key: row[key] for key in ("Date", "Close", "RSI7", "RSI14", "RSI30", "BIAS60", "BIAS120")}, {
            "Date": prices[119]["Date"], "Close": 219, "RSI7": 100, "RSI14": 100,
            "RSI30": 100, "BIAS60": 15.57, "BIAS120": 37.30,
        })
        def cents(value):
            number = round(float(value), 2)
            return 0.0 if number == 0.0 else number

        self.assertEqual(row["MACD"], cents(line.iloc[119]))
        self.assertEqual(row["MACDSignal"], cents(signal.iloc[119]))
        self.assertEqual(row["MACDHist"], cents(hist.iloc[119]))
        self.assertEqual(row["MACDHist"], 0.0)
        self.assertGreater(row["MACD"], 0)
        self.assertFalse((self.data_dir / "hsi_indicators.csv").exists())

    def test_ema_is_seeded_by_the_simple_average(self):
        series = pd.Series([float(i) for i in range(1, 14)])
        result = hsi_rsi.ema(series, 12)
        self.assertTrue(math.isnan(result.iloc[10]))
        self.assertEqual(float(result.iloc[11]), 6.5)
        # k = 2/13; next value 13 → 13 * 2/13 + 6.5 * 11/13 = 7.5
        self.assertAlmostEqual(float(result.iloc[12]), 7.5, places=12)

    def test_macd_is_fast_minus_slow_and_signal_is_its_ema(self):
        close = pd.Series([100 + i * 0.5 + (i % 5) for i in range(60)], dtype=float)
        line, signal, hist = hsi_rsi.macd(close)
        pd.testing.assert_series_equal(line, hsi_rsi.ema(close, 12) - hsi_rsi.ema(close, 26))
        pd.testing.assert_series_equal(signal, hsi_rsi.ema(line, 9))
        pd.testing.assert_series_equal(hist, line - signal)
        self.assertTrue(math.isnan(line.iloc[24]))
        self.assertFalse(math.isnan(line.iloc[25]))
        self.assertTrue(math.isnan(signal.iloc[32]))
        self.assertFalse(math.isnan(signal.iloc[33]))
        self.assertGreater(line.iloc[33], 0)

    def test_invalid_or_insufficient_prices_do_not_overwrite_output(self):
        self.output_path.write_text("unchanged", encoding="utf-8")
        dates = pd.date_range("2025-01-01", periods=120)
        prices = [{"Date": day.strftime("%Y-%m-%d"), "Close": 100 + i} for i, day in enumerate(dates)]
        for records, error in (
            (prices[:-1], "at least 120"),
            (prices[:-1] + [prices[0]], "duplicate date"),
            (prices[:-1] + [{**prices[-1], "Close": None}], "invalid Close"),
            (prices[:-1] + [{**prices[-1], "Date": "2025-02-30"}], "invalid or duplicate date"),
        ):
            with self.subTest(error=error):
                self.write_prices(records)
                with self.assertRaisesRegex(ValueError, error):
                    hsi_rsi.main()
                self.assertEqual(self.output_path.read_text(encoding="utf-8"), "unchanged")


if __name__ == "__main__":
    unittest.main()
