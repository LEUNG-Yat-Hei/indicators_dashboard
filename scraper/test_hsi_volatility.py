import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import pandas as pd

from scraper import scrape_hsi_volatility


def history(rows):
    frame = pd.DataFrame(rows).set_index("Date")
    frame.index = pd.DatetimeIndex(frame.index, name="Date")
    return frame


class HsiVolatilityTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp_dir.cleanup)
        self.outdir = Path(self.temp_dir.name)
        self.output = self.outdir / scrape_hsi_volatility.FILENAME
        self.rows = [
            {"Date": "2026-01-05", "Open": 20.0, "High": 22.0, "Low": 19.0, "Close": 21.0, "Volume": 0},
            {"Date": "2026-01-02", "Open": 19.0, "High": 21.0, "Low": 18.0, "Close": 20.0, "Volume": 0},
        ]
        self.ticker_patch = patch.object(scrape_hsi_volatility.yf, "Ticker")
        self.ticker = self.ticker_patch.start()
        self.addCleanup(self.ticker_patch.stop)

    def test_downloads_and_writes_sorted_daily_history_with_metadata(self):
        self.ticker.return_value.history.return_value = history(self.rows)
        records, incomplete_latest = scrape_hsi_volatility.download_history()
        self.assertIsNone(incomplete_latest)
        scrape_hsi_volatility.write_output(records, self.outdir)

        self.ticker.assert_called_once_with("^HSIL")
        self.ticker.return_value.history.assert_called_once_with(
            period="max", interval="1d", auto_adjust=False, raise_errors=True
        )
        payload = json.loads(self.output.read_text(encoding="utf-8"))
        self.assertEqual(payload["data"], list(reversed(self.rows)))
        self.assertEqual(payload["meta"]["ticker"], "^HSIL")
        self.assertEqual(payload["meta"]["count"], 2)
        self.assertEqual(payload["meta"]["date_range"], ["2026-01-02", "2026-01-05"])
        self.assertEqual(payload["meta"]["data_as_of"], "2026-01-05")

    def test_invalid_or_empty_download_preserves_existing_file(self):
        self.output.write_text("existing data", encoding="utf-8")
        for frame in (
            pd.DataFrame(),
            history([self.rows[0], self.rows[0]]),
            history([{**self.rows[0], "Close": float("nan")}]),
            history([{**self.rows[0], "Volume": -1}]),
        ):
            with self.subTest(frame=frame):
                self.ticker.return_value.history.return_value = frame
                with self.assertRaises((RuntimeError, ValueError)):
                    records, incomplete_latest = scrape_hsi_volatility.download_history()
                    scrape_hsi_volatility.write_output(records, self.outdir, incomplete_latest)
                self.assertEqual(self.output.read_text(encoding="utf-8"), "existing data")

    def test_yahoo_error_does_not_overwrite_existing_file(self):
        self.output.write_text("existing data", encoding="utf-8")
        self.ticker.return_value.history.side_effect = RuntimeError("Yahoo unavailable")
        with self.assertRaisesRegex(RuntimeError, "Yahoo unavailable"):
            records, incomplete_latest = scrape_hsi_volatility.download_history("1y")
            scrape_hsi_volatility.write_output(records, self.outdir, incomplete_latest)
        self.assertEqual(self.output.read_text(encoding="utf-8"), "existing data")

    def test_missing_latest_close_uses_previous_complete_date(self):
        self.ticker.return_value.history.return_value = history([
            *self.rows, {**self.rows[0], "Date": "2026-01-06", "Close": float("nan")},
        ])
        records, incomplete_latest = scrape_hsi_volatility.download_history()
        scrape_hsi_volatility.write_output(records, self.outdir, incomplete_latest)

        payload = json.loads(self.output.read_text(encoding="utf-8"))
        self.assertEqual(incomplete_latest, "2026-01-06")
        self.assertEqual(payload["meta"]["incomplete_latest_date"], "2026-01-06")
        self.assertEqual(payload["meta"]["data_as_of"], "2026-01-05")
        self.assertEqual(len(payload["data"]), 2)

    def test_missing_historical_close_is_not_silently_discarded(self):
        self.ticker.return_value.history.return_value = history([
            {**self.rows[1], "Close": float("nan")}, self.rows[0],
        ])
        with self.assertRaisesRegex(ValueError, "Invalid Close"):
            scrape_hsi_volatility.download_history()


if __name__ == "__main__":
    unittest.main()
