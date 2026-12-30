import json
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

import update_all
from agent import pipeline
from scraper.dataset_validation import FILES
from scraper.hsi_rsi_bias import INDICATORS, METHODS


DAY = "2026-01-02"


def wrapped(rows, **metadata):
    return {
        "meta": {"count": len(rows), "date_range": [rows[0]["Date"], rows[-1]["Date"]], **metadata},
        "data": rows,
    }


class UpdateAllTests(unittest.TestCase):
    def setUp(self):
        analysis = patch.object(pipeline, "update_analysis", return_value=True)
        self.mock_analysis = analysis.start()
        self.addCleanup(analysis.stop)
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.data = Path(self.directory.name)
        self.price = {"Date": DAY, "Open": 100, "High": 102, "Low": 99, "Close": 101, "Volume": 0}
        self.indicator = {
            "Date": DAY, "Close": 101, "RSI7": 50, "RSI14": 50, "RSI30": 50,
            "BIAS60": 1, "BIAS120": 1, "MACD": 1.5, "MACDSignal": 0.5, "MACDHist": 1.0,
        }
        self.payloads = {
            "price": [self.price],
            "technical": wrapped([self.indicator], symbol="^HSI", indicators=INDICATORS, methods=METHODS),
            "breadth": wrapped([{"Date": DAY, "Breadth20": 20, "Breadth50": 30, "Breadth200": 40}],
                               source_url="https://f10.org/index/hsi/",
                               definition="% of HSI constituents closing above 20/50/200-day WMA", data_as_of=DAY),
            "ah_premium": wrapped([{"Date": DAY, "Close": 130}],
                                  source_url="https://www.hsi.com.hk/en-hk/indexes/all-indexes/", data_as_of=DAY),
            "volatility": wrapped([self.price], ticker="^HSIL",
                                  source_url="https://finance.yahoo.com/quote/%5EHSIL/", data_as_of=DAY),
        }
        for key in FILES:
            self.write(key, self.payloads[key])

    def write(self, key, payload):
        (self.data / FILES[key]).write_text(json.dumps(payload), encoding="utf-8")

    def status(self):
        return json.loads((self.data / "scrape_status.json").read_text())

    def test_incomplete_latest_and_failed_source_keep_valid_data(self):
        previous_breadth = (self.data / FILES["breadth"]).read_bytes()

        def run(command, **kwargs):
            name = Path(command[1]).name
            if name == "scrape_f10_breadth.py":
                (self.data / FILES["breadth"]).write_text("corrupted")
                return SimpleNamespace(returncode=1)
            if name == "scrape_hsi_volatility.py":
                payload = self.payloads["volatility"]
                payload["meta"]["incomplete_latest_date"] = "2026-01-05"
                self.write("volatility", payload)
            return SimpleNamespace(returncode=0)

        with patch.object(update_all.subprocess, "run", side_effect=run) as run_process:
            self.assertEqual(update_all.run_all(self.data), 0)
        self.assertEqual(run_process.call_count, 5)
        self.assertEqual((self.data / FILES["breadth"]).read_bytes(), previous_breadth)
        sources = self.status()["sources"]
        self.assertEqual(sources["breadth"], {"state": "warning", "data_as_of": DAY, "issue": "update_failed"})
        self.assertEqual(sources["volatility"]["issue"], "incomplete_latest")
        self.assertEqual(sources["volatility"]["unavailable_date"], "2026-01-05")
        self.assertEqual(sources["price"]["state"], "ok")
        self.mock_analysis.assert_called_once_with(self.data, datasets_valid=True)

    def test_invalid_output_restores_cache_and_continues(self):
        before = (self.data / FILES["ah_premium"]).read_bytes()

        def run(command, **kwargs):
            if Path(command[1]).name == "scrape_hsahp.py":
                (self.data / FILES["ah_premium"]).write_text("{}")
            return SimpleNamespace(returncode=0)

        with patch.object(update_all.subprocess, "run", side_effect=run):
            self.assertEqual(update_all.run_all(self.data), 0)
        self.assertEqual((self.data / FILES["ah_premium"]).read_bytes(), before)
        self.assertEqual(self.status()["sources"]["ah_premium"]["issue"], "invalid_output")
        self.assertEqual(self.status()["sources"]["volatility"]["state"], "ok")

    def test_older_source_output_does_not_replace_newer_cache(self):
        before = (self.data / FILES["ah_premium"]).read_bytes()

        def run(command, **kwargs):
            if Path(command[1]).name == "scrape_hsahp.py":
                older = "2026-01-01"
                self.write("ah_premium", wrapped(
                    [{"Date": older, "Close": 129}],
                    source_url="https://www.hsi.com.hk/en-hk/indexes/all-indexes/", data_as_of=older,
                ))
            return SimpleNamespace(returncode=0)

        with patch.object(update_all.subprocess, "run", side_effect=run):
            self.assertEqual(update_all.run_all(self.data), 0)
        self.assertEqual((self.data / FILES["ah_premium"]).read_bytes(), before)
        self.assertEqual(self.status()["sources"]["ah_premium"]["issue"], "older_output")

    def test_missing_cache_is_error_but_other_sources_still_run(self):
        (self.data / FILES["breadth"]).unlink()

        def run(command, **kwargs):
            return SimpleNamespace(returncode=int(Path(command[1]).name == "scrape_f10_breadth.py"))

        with patch.object(update_all.subprocess, "run", side_effect=run) as run_process:
            self.assertEqual(update_all.run_all(self.data), 1)
        self.assertEqual(run_process.call_count, 5)
        self.assertEqual(self.status()["sources"]["breadth"]["state"], "error")
        self.assertEqual(self.status()["sources"]["volatility"]["state"], "ok")

    def test_failed_price_update_marks_derived_indicators_as_stale(self):
        def run(command, **kwargs):
            return SimpleNamespace(returncode=int(Path(command[1]).name == "hsi_market_price.py"))

        with patch.object(update_all.subprocess, "run", side_effect=run):
            self.assertEqual(update_all.run_all(self.data), 0)
        sources = self.status()["sources"]
        self.assertEqual(sources["price"]["state"], "warning")
        self.assertEqual(sources["technical"]["issue"], "upstream_stale")

    def test_incomplete_latest_price_is_shown_for_price_and_indicators(self):
        def run(command, **kwargs):
            if Path(command[1]).name == "hsi_market_price.py":
                Path(kwargs["env"]["DASHBOARD_UPDATE_NOTICE"]).write_text(
                    json.dumps({"unavailable_date": "2026-01-05"}), encoding="utf-8"
                )
            return SimpleNamespace(returncode=0)

        with patch.object(update_all.subprocess, "run", side_effect=run):
            self.assertEqual(update_all.run_all(self.data), 0)
        sources = self.status()["sources"]
        self.assertEqual(sources["price"]["unavailable_date"], "2026-01-05")
        self.assertEqual(sources["price"]["issue"], "incomplete_latest")
        self.assertEqual(sources["technical"]["issue"], "upstream_stale")

    def test_runs_actual_subprocesses_from_any_working_directory(self):
        scripts = self.data / "scraper"
        scripts.mkdir()
        for _, name, *_ in update_all.STEPS:
            (scripts / name).write_text("print('fixture scraper')\n", encoding="utf-8")
        with patch.object(update_all, "ROOT", self.data):
            self.assertEqual(update_all.run_all(self.data), 0)
        self.assertTrue(all(entry["state"] == "ok" for entry in self.status()["sources"].values()))

    def test_failed_indicator_update_cannot_reuse_inconsistent_indicators(self):
        def run(command, **kwargs):
            name = Path(command[1]).name
            if name == "hsi_market_price.py":
                self.write("price", [{**self.price, "Close": 102}])
            return SimpleNamespace(returncode=int(name == "hsi_rsi_bias.py"))

        with patch.object(update_all.subprocess, "run", side_effect=run):
            self.assertEqual(update_all.run_all(self.data), 1)
        self.assertEqual(self.status()["sources"]["technical"]["state"], "error")
        self.assertEqual(self.status()["sources"]["volatility"]["state"], "ok")

    def test_analysis_failure_marks_update_failed(self):
        with patch.object(update_all.subprocess, "run", return_value=SimpleNamespace(returncode=0)), \
             patch.object(pipeline, "update_analysis", return_value=False) as analysis:
            self.assertEqual(update_all.run_all(self.data), 1)
        analysis.assert_called_once_with(self.data, datasets_valid=True)


if __name__ == "__main__":
    unittest.main()
