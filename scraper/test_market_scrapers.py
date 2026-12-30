import json
import sys
import tempfile
import unittest
from datetime import date, timedelta
from pathlib import Path
from unittest.mock import patch

from scraper import scrape_f10_breadth, scrape_hsahp


class MarketScraperOutputTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp_dir.cleanup)
        self.outdir = Path(self.temp_dir.name)
        self.ah_rows = [
            {"date": "2026-01-02", "hsahp": 130.12},
            {"date": "2026-01-05", "hsahp": 131.34},
        ]
        self.breadth_rows = [
            {"date": "2026-01-02", "breadth20": 12.34, "breadth50": 45.67, "breadth200": 78.9, "close": 25000},
            {"date": "2026-01-05", "breadth20": 20.0, "breadth50": 40.0, "breadth200": 60.0, "close": 25100},
        ]

    def test_json_records_and_metadata_preserve_source_values(self):
        for module, name, rows, expected in (
            (scrape_hsahp, "hsahp", self.ah_rows, {"Date": "2026-01-02", "Close": 130.12}),
            (scrape_f10_breadth, "hsi_breadth", self.breadth_rows,
             {"Date": "2026-01-02", "Breadth20": 12.34, "Breadth50": 45.67, "Breadth200": 78.9, "Close": 25000}),
        ):
            with self.subTest(name=name):
                module.write_outputs(rows, self.outdir)
                payload = json.loads((self.outdir / f"{name}.json").read_text())
                self.assertEqual(payload["data"][0], expected)
                self.assertEqual(payload["meta"]["count"], 2)
                self.assertEqual(payload["meta"]["date_range"], ["2026-01-02", "2026-01-05"])
                self.assertEqual(payload["meta"]["data_as_of"], "2026-01-05")
                self.assertIn("source_url", payload["meta"])
                self.assertIn("definition", payload["meta"])
                csv_path = self.outdir / f"{name}.csv"
                self.assertFalse(csv_path.exists())
                csv_path.write_text("existing CSV", encoding="utf-8")
                module.write_outputs(rows, self.outdir)
                self.assertEqual(csv_path.read_text(encoding="utf-8"), "existing CSV")

    def test_fresh_current_format_cache_avoids_network(self):
        for module, name, rows in (
            (scrape_hsahp, "hsahp", self.ah_rows),
            (scrape_f10_breadth, "hsi_breadth", self.breadth_rows),
        ):
            with self.subTest(name=name):
                module.write_outputs(rows, self.outdir)
                with patch.object(module, "DATA_DIR", self.outdir), patch.object(
                    sys, "argv", ["scraper"]
                ), patch.object(module.requests, "Session") as session:
                    self.assertEqual(module.main(), 0)
                    session.assert_not_called()

    def test_fresh_legacy_cache_is_refreshed_in_new_format(self):
        dates = [(date(2026, 1, 1) + timedelta(days=i)).isoformat() for i in range(30)]
        for module, name in ((scrape_hsahp, "hsahp"), (scrape_f10_breadth, "hsi_breadth")):
            with self.subTest(name=name):
                path = self.outdir / f"{name}.json"
                path.write_text(json.dumps({"rows": [{"date": dates[0]}]}))
                if module is scrape_hsahp:
                    raw = [{"date": day, "close": "130.0"} for day in dates]
                    fetch_name = "fetch_value_history"
                else:
                    raw = {"dates": dates, "breadth": [[10.0] * 30, [20.0] * 30, [30.0] * 30], "close": [25000.0] * 30}
                    fetch_name = "find_embedded_series"
                with patch.object(module, "DATA_DIR", self.outdir), patch.object(
                    sys, "argv", ["scraper"]
                ), patch.object(module.requests, "Session"), patch.object(
                    module, fetch_name, return_value=raw
                ) as fetch, patch.object(module, "warnings", return_value=[]):
                    self.assertEqual(module.main(), 0)
                    fetch.assert_called_once()
                payload = json.loads(path.read_text())
                self.assertEqual(len(payload["data"]), 30)
                self.assertEqual(payload["data"][0]["Date"], dates[0])
                self.assertIn("Close", payload["data"][0])

    def test_ah_missing_latest_close_is_reported(self):
        dates = [(date(2026, 1, 1) + timedelta(days=i)).isoformat() for i in range(31)]
        raw = [{"date": day, "close": "130.0"} for day in dates[:-1]]
        raw.append({"date": dates[-1], "close": None})
        with patch.object(scrape_hsahp, "DATA_DIR", self.outdir), patch.object(
            sys, "argv", ["scraper", "--force"]
        ), patch.object(scrape_hsahp.requests, "Session"), patch.object(
            scrape_hsahp, "fetch_value_history", return_value=raw
        ), patch.object(scrape_hsahp, "warnings", return_value=[]):
            self.assertEqual(scrape_hsahp.main(), 0)
        payload = json.loads((self.outdir / "hsahp.json").read_text())
        self.assertEqual(payload["meta"]["incomplete_latest_date"], dates[-1])
        self.assertEqual(payload["meta"]["data_as_of"], dates[-2])

    def test_breadth_missing_latest_series_is_reported(self):
        dates = [(date(2026, 1, 1) + timedelta(days=i)).isoformat() for i in range(31)]
        data_map = {
            key: {"dates": dates, "values": [value] * 31}
            for key, value in (("above_20", 20), ("above_50", 50), ("above_200", 80), ("close", 25000))
        }
        data_map["above_50"]["values"][-1] = None
        raw = scrape_f10_breadth.find_embedded_series(f"const dataMap = {json.dumps(data_map)};")
        self.assertIsNotNone(raw)
        self.assertEqual(raw["incomplete_latest_date"], dates[-1])
        self.assertEqual(raw["dates"][-1], dates[-2])


if __name__ == "__main__":
    unittest.main()
