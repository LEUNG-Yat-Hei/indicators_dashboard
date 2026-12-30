"""Update dashboard datasets, retaining validated data when a source fails."""

import json
import os
import subprocess
import sys
import tempfile
from datetime import date, datetime, timezone
from pathlib import Path

from scraper.dataset_validation import FILES, validate_dataset


ROOT = Path(__file__).resolve().parent
DATA_DIR = ROOT / "data"
STEPS = (
    ("price", "hsi_market_price.py", "--update"),
    ("technical", "hsi_rsi_bias.py"),
    ("breadth", "scrape_f10_breadth.py", "--force"),
    ("ah_premium", "scrape_hsahp.py", "--force"),
    ("volatility", "scrape_hsi_volatility.py"),
)


def atomic_write(path, content):
    path.parent.mkdir(parents=True, exist_ok=True)
    temp_path = None
    try:
        with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as file:
            temp_path = Path(file.name)
            os.fchmod(file.fileno(), path.stat().st_mode & 0o777 if path.exists() else 0o644)
            file.write(content)
        os.replace(temp_path, path)
    finally:
        if temp_path is not None:
            temp_path.unlink(missing_ok=True)


def read_valid(key, path, prices=None):
    try:
        content = path.read_bytes()
        last, rows, metadata = validate_dataset(key, content, prices)
        return content, last, rows, metadata
    except (OSError, ValueError, UnicodeError) as exc:
        print(f"WARNING: {path.name} is unavailable or invalid: {exc}", file=sys.stderr)
        return None


def run_step(script, args):
    with tempfile.TemporaryDirectory() as directory:
        notice_path = Path(directory) / "notice.json"
        env = {**os.environ, "DASHBOARD_UPDATE_NOTICE": str(notice_path)}
        result = subprocess.run(
            [sys.executable, str(ROOT / "scraper" / script), *args],
            cwd=ROOT, check=False, env=env,
        )
        notice = None
        if result.returncode == 0 and notice_path.exists():
            notice = json.loads(notice_path.read_text(encoding="utf-8"))
            if not isinstance(notice, dict) or not isinstance(notice.get("unavailable_date"), str):
                raise ValueError("Invalid scraper notice")
            day = notice["unavailable_date"]
            if date.fromisoformat(day).isoformat() != day:
                raise ValueError("Invalid scraper notice date")
        return result.returncode, notice


def run_all(data_dir=DATA_DIR):
    status_path = data_dir / "scrape_status.json"
    status = {
        "started_at": datetime.now(timezone.utc).isoformat(),
        "sources": {key: {"state": "pending", "data_as_of": None, "issue": None} for key in FILES},
    }

    def save_status():
        atomic_write(status_path, (json.dumps(status, ensure_ascii=False, indent=2) + "\n").encode())

    save_status()
    prices = None
    failed = False
    for key, script, *args in STEPS:
        path = data_dir / FILES[key]
        old_content = path.read_bytes() if path.exists() else None
        previous = read_valid(key, path, prices)
        if key == "technical" and prices is None:
            print("ERROR: cannot calculate indicators without valid HSI prices", file=sys.stderr)
            status["sources"][key] = {"state": "error", "data_as_of": None, "issue": "missing_prices"}
            failed = True
            save_status()
            continue

        print(f"\nRunning {script} {' '.join(args)}", flush=True)
        notice = None
        try:
            returncode, notice = run_step(script, args)
            succeeded = returncode == 0
            if not succeeded:
                print(f"ERROR: {script} exited with status {returncode}", file=sys.stderr)
        except (OSError, ValueError, UnicodeError) as exc:
            print(f"ERROR: {script} could not complete its update: {exc}", file=sys.stderr)
            succeeded = False

        current = read_valid(key, path, prices) if succeeded else None
        issue = None
        if succeeded and current is None:
            issue = "invalid_output"
        elif not succeeded:
            issue = "update_failed"
        elif previous and current and current[1] < previous[1]:
            print(f"WARNING: {script} returned older data; retaining the saved dataset", file=sys.stderr)
            issue = "older_output"

        if issue:
            if old_content is not None:
                atomic_write(path, old_content)
            elif path.exists():
                path.unlink()
            current = previous
            if current is None:
                failed = True
                status["sources"][key] = {"state": "error", "data_as_of": None, "issue": issue}
                save_status()
                continue
            print(f"WARNING: using saved {path.name} through {current[1]}", file=sys.stderr)
            state = "warning"
        else:
            state = "ok"
            if notice or (current and current[3].get("incomplete_latest_date")):
                issue = "incomplete_latest"
                state = "warning"
            elif key == "technical" and status["sources"]["price"]["state"] == "warning":
                issue = "upstream_stale"
                state = "warning"
        assert current is not None
        entry = {"state": state, "data_as_of": current[1], "issue": issue}
        if issue == "incomplete_latest":
            entry["unavailable_date"] = notice["unavailable_date"] if notice else current[3]["incomplete_latest_date"]
        status["sources"][key] = entry
        if key == "price":
            prices = {row["Date"]: row["Close"] for row in current[2]}
        save_status()
    from agent.pipeline import update_analysis

    print("\nUpdating market analysis", flush=True)
    analysis_ok = update_analysis(data_dir, datasets_valid=not failed)
    return 1 if failed or not analysis_ok else 0


if __name__ == "__main__":
    raise SystemExit(run_all())
