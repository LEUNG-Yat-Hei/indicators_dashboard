import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import pandas as pd

from scraper import hsi_market_price


class DownloadAndSaveTests(unittest.TestCase):
    def test_saves_json_in_data_directory_from_another_working_directory(self):
        history = pd.DataFrame(
            {
                "Open": [1.0],
                "High": [2.0],
                "Low": [0.5],
                "Close": [1.5],
                "Volume": [100],
            },
            index=pd.DatetimeIndex(["2026-01-02"], name="Date"),
        )
        with tempfile.TemporaryDirectory() as temp_dir:
            data_dir = Path(temp_dir) / "data"
            original_cwd = Path.cwd()
            try:
                os.chdir(temp_dir)
                with patch.object(hsi_market_price, "DATA_DIR", data_dir), patch.object(
                    hsi_market_price.yf, "Ticker"
                ) as ticker:
                    ticker.return_value.history.return_value = history
                    result = hsi_market_price.download_and_save("^HSI", "prices.json")
            finally:
                os.chdir(original_cwd)

            ticker.assert_called_once_with("^HSI")
            ticker.return_value.history.assert_called_once_with(period="20y", interval="1d")
            self.assertEqual(result["Date"].tolist(), ["2026-01-02"])
            with (data_dir / "prices.json").open() as output:
                saved = json.load(output)
            self.assertEqual(saved[0]["Date"], "2026-01-02")
            self.assertEqual(saved[0]["Close"], 1.5)
            self.assertFalse((Path(temp_dir) / "prices.json").exists())

    def test_data_directory_is_relative_to_the_repository(self):
        self.assertEqual(
            hsi_market_price.DATA_DIR,
            Path(hsi_market_price.__file__).resolve().parent.parent / "data",
        )


class DownloadTodayTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp_dir.cleanup)
        self.data_dir = Path(self.temp_dir.name)
        self.path = self.data_dir / hsi_market_price.DAILY_FILENAME
        self.rows = [
            {"Date": "2026-01-02", "Open": 1.0, "High": 2.0, "Low": 0.5, "Close": 1.5, "Volume": 100},
            {"Date": "2026-01-05", "Open": 2.0, "High": 3.0, "Low": 1.5, "Close": 2.5, "Volume": 200},
        ]
        self.path.write_text(json.dumps(self.rows), encoding="utf-8")
        self.data_patch = patch.object(hsi_market_price, "DATA_DIR", self.data_dir)
        self.data_patch.start()
        self.addCleanup(self.data_patch.stop)
        self.ticker_patch = patch.object(hsi_market_price.yf, "Ticker")
        self.ticker = self.ticker_patch.start()
        self.addCleanup(self.ticker_patch.stop)

    def set_history(self, rows):
        history = pd.DataFrame(rows).set_index("Date")
        history.index = pd.DatetimeIndex(history.index, name="Date")
        self.ticker.return_value.history.return_value = history

    def test_backfills_missing_dates_and_updates_existing_date_idempotently(self):
        updated = {**self.rows[1], "Close": 2.75}
        new = {**self.rows[1], "Date": "2026-01-06", "Close": 2.8}
        later = {**self.rows[1], "Date": "2026-01-07", "Close": 2.9}
        self.set_history([updated, new, later])
        hsi_market_price.download_today()
        self.ticker.return_value.history.assert_called_once_with(
            start="2026-01-05", interval="1d", raise_errors=True
        )
        self.assertEqual(json.loads(self.path.read_text()), [self.rows[0], updated, new, later])

        before = self.path.read_bytes()
        self.set_history([later])
        hsi_market_price.download_today()
        self.assertEqual(self.path.read_bytes(), before)

    def test_invalid_or_empty_download_preserves_existing_file(self):
        before = self.path.read_bytes()
        self.ticker.return_value.history.return_value = pd.DataFrame()
        with self.assertRaisesRegex(RuntimeError, "No HSI price data"):
            hsi_market_price.download_today()
        self.assertEqual(self.path.read_bytes(), before)

        self.set_history([
            {**self.rows[1], "Close": float("nan")},
            {**self.rows[1], "Date": "2026-01-06"},
        ])
        with self.assertRaisesRegex(ValueError, "invalid Close"):
            hsi_market_price.download_today()
        self.assertEqual(self.path.read_bytes(), before)

    def test_missing_latest_close_keeps_newer_complete_rows(self):
        complete = {**self.rows[1], "Date": "2026-01-06", "Close": 2.8}
        incomplete = {**self.rows[1], "Date": "2026-01-07", "Close": float("nan")}
        self.set_history([self.rows[1], complete, incomplete])

        self.assertEqual(hsi_market_price.download_today(), "2026-01-07")
        self.assertEqual(json.loads(self.path.read_text()), [*self.rows, complete])

    def test_only_missing_latest_close_retains_existing_data(self):
        before = self.path.read_bytes()
        self.set_history([{**self.rows[1], "Close": float("nan")}])
        self.assertEqual(hsi_market_price.download_today(), "2026-01-05")
        self.assertEqual(self.path.read_bytes(), before)

    def test_missing_close_before_requested_start_is_rejected(self):
        before = self.path.read_bytes()
        self.set_history([{**self.rows[0], "Close": float("nan")}])
        with self.assertRaisesRegex(ValueError, "before the requested start"):
            hsi_market_price.download_today()
        self.assertEqual(self.path.read_bytes(), before)

    def test_source_error_preserves_existing_file(self):
        before = self.path.read_bytes()
        self.ticker.return_value.history.side_effect = RuntimeError("Yahoo unavailable")
        with self.assertRaisesRegex(RuntimeError, "Yahoo unavailable"):
            hsi_market_price.download_today()
        self.assertEqual(self.path.read_bytes(), before)

    def test_invalid_existing_data_is_not_overwritten(self):
        self.path.write_text('{"not": "records"}', encoding="utf-8")
        with self.assertRaisesRegex(ValueError, "non-empty array"):
            hsi_market_price.download_today()
        self.assertEqual(self.path.read_text(), '{"not": "records"}')
        self.ticker.assert_not_called()


if __name__ == "__main__":
    unittest.main()
