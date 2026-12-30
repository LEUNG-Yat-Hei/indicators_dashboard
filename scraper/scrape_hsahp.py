"""
Fetch Hang Seng Stock Connect China AH Premium Index (HSAHP) daily history
directly from Hang Seng Indexes (hsi.com.hk) and organize it for direct
consumption by the dashboard.

Output (written to the repository data directory, or --outdir):
  hsahp.json  {meta: {...}, data: [{Date, Close}, ...]}

How it works (verified live 2026-12-29):
  HSIL's index pages are a React SPA; the chart data comes from a public
  JSON API (no login) that the page itself calls:

    GET https://www.hsi.com.hk/api/wsit-hsi-ddoc-ea-public-website-proxy
        /v1/product-data/pub/indexes/metadata/v2
        ?data=valueHistoryPub&language=en-hk&indexCodes=01044.00

  indexCode 01044.00 = HSAHP (series "ahpremium"; found via the same API
  with data=allIndexes). Response: {code:"0", data:[{indexCode, indexName,
  valueHistory:[{date:"YYYY-MM-DD", close:"134.70"}, ...]}]}.
  The public endpoint returns ~5 years of daily closes (1,266 rows,
  2021-12-27 to 2026-12-28 on the verification run). Longer history is a
  licensed HSIL data product -- this script does not try to obtain it.

  Fallback if the API shape changes: the index page
  https://www.hsi.com.hk/en-hk/indexes/all-indexes/ (strategy indexes,
  series ahpremium) renders the same data; re-check its network calls.

Notes:
  - One polite request per run; results are cached to disk and only
    re-fetched if older than --max-age-hours (default 6).
  - robots.txt on hsi.com.hk allows all crawling (User-agent: * / Allow: /).
    That is not a data licence: HSIL sells index data licensing for
    display/redistribution/commercial use. Keep this to internal dashboard
    use with attribution (數據來源：恒生指數有限公司); do not redistribute
    the series or use it commercially without an HSIL licence.
  - HSAHP > 100: A shares at a premium to H shares on average;
    = 100: par; < 100: A shares at a discount. It is a ratio index,
    not a price. It is published on days when either the mainland or HK
    market is open, so its calendar can include HK holidays
    (e.g. 2026-12-25) -- align to HSI trading days in the dashboard if
    you plot them together.
"""
from __future__ import annotations

import argparse
import json
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

import requests

API_URL = ("https://www.hsi.com.hk/api/wsit-hsi-ddoc-ea-public-website-proxy"
           "/v1/product-data/pub/indexes/metadata/v2")
INDEX_CODE = "01044.00"  # Hang Seng Stock Connect China AH Premium Index
SOURCE_URL = "https://www.hsi.com.hk/en-hk/indexes/all-indexes/"
HEADERS = {
    "User-Agent": "Mozilla/5.0 (compatible; personal-dashboard/1.0)",
    "Accept": "application/json",
    "Accept-Language": "en-HK,en;q=0.9,zh-HK;q=0.8",
}
DATA_DIR = Path(__file__).resolve().parent.parent / "data"


def fetch_value_history(session: requests.Session) -> list[dict]:
    """Strategy 1 (only strategy needed): public JSON API, valueHistoryPub."""
    r = session.get(API_URL, headers=HEADERS, timeout=30, params={
        "data": "valueHistoryPub",
        "language": "en-hk",
        "indexCodes": INDEX_CODE,
    })
    r.raise_for_status()
    payload = r.json()
    if str(payload.get("code")) != "0":
        raise RuntimeError(f"HSIL API returned code={payload.get('code')} "
                           f"message={payload.get('message')}")
    for entry in payload.get("data") or []:
        if entry.get("indexCode") == INDEX_CODE and entry.get("valueHistory"):
            print(f"[api] {entry.get('indexName')} ({INDEX_CODE}): "
                  f"{len(entry['valueHistory'])} points")
            return entry["valueHistory"]
    raise RuntimeError("HSIL API response contained no valueHistory for "
                       f"indexCode {INDEX_CODE}; page/API may have changed -- "
                       "re-check the index page's network calls")


def organize(raw: list[dict]) -> list[dict]:
    rows = [{"date": str(p["date"])[:10], "hsahp": round(float(p["close"]), 2)}
            for p in raw if p.get("date") and p.get("close") not in (None, "")]
    rows.sort(key=lambda r: r["date"])
    dedup = {r["date"]: r for r in rows}  # keep last per date
    return [dedup[d] for d in sorted(dedup)]


def validate(rows: list[dict]) -> list[str]:
    problems = []
    if len(rows) < 30:
        problems.append(f"only {len(rows)} rows")
    for r in rows:
        if not 50 <= r["hsahp"] <= 300:  # plausible HSAHP range
            problems.append(f"{r['date']} hsahp={r['hsahp']} outside [50,300]")
    dates = [r["date"] for r in rows]
    if dates != sorted(dates) or len(set(dates)) != len(dates):
        problems.append("dates not sorted/unique")
    return problems


def warnings(rows: list[dict]) -> list[str]:
    out = []
    if len(rows) >= 2 and rows[-1]["hsahp"] == rows[-2]["hsahp"]:
        out.append(f"latest value {rows[-1]['hsahp']} on {rows[-1]['date']} "
                   f"exactly repeats {rows[-2]['date']} -- may be stale; "
                   "cross-check before displaying")
    if rows:
        age_days = (datetime.now(timezone.utc).date()
                    - datetime.strptime(rows[-1]["date"], "%Y-%m-%d").date()).days
        if age_days > 5:
            out.append(f"latest data is {age_days} days old "
                       f"({rows[-1]['date']}) -- show the as-of date prominently")
    return out


def write_outputs(rows: list[dict], outdir: Path, incomplete_latest: str | None = None) -> None:
    outdir.mkdir(parents=True, exist_ok=True)
    payload = {
        "meta": {
            "source": "Hang Seng Indexes Company Limited",
            "source_url": SOURCE_URL,
            "definition": ("Hang Seng Stock Connect China AH Premium Index (HSAHP): "
                           "average A-share premium over H shares; 100 = par, "
                           ">100 = A-share premium, <100 = A-share discount"),
            "scraped_at": datetime.now(timezone.utc).isoformat(),
            "data_as_of": rows[-1]["date"],
            "count": len(rows),
            "date_range": [rows[0]["date"], rows[-1]["date"]],
            "incomplete_latest_date": incomplete_latest,
        },
        "data": [{"Date": row["date"], "Close": row["hsahp"]} for row in rows],
    }
    json_path = outdir / "hsahp.json"
    json_path.write_text(json.dumps(payload, ensure_ascii=False, indent=1))
    print(f"wrote {json_path} ({len(rows)} rows, "
          f"{rows[0]['date']} to {rows[-1]['date']})")


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--outdir", default=str(DATA_DIR))
    ap.add_argument("--max-age-hours", type=float, default=6)
    ap.add_argument("--force", action="store_true", help="ignore cache age")
    args = ap.parse_args()
    outdir = Path(args.outdir)
    cache = outdir / "hsahp.json"
    if cache.exists() and not args.force:
        age_h = (time.time() - cache.stat().st_mtime) / 3600
        if age_h < args.max_age_hours:
            try:
                cached = json.loads(cache.read_text(encoding="utf-8"))
            except (OSError, ValueError) as e:
                print(f"WARNING: cannot read cache {cache}: {e}; re-fetching", file=sys.stderr)
            else:
                if (isinstance(cached, dict) and isinstance(cached.get("meta"), dict)
                        and cached["meta"].get("source_url") == SOURCE_URL
                        and isinstance(cached.get("data"), list) and cached["data"]
                        and all(isinstance(row, dict) and {"Date", "Close"} <= row.keys()
                                for row in cached["data"])):
                    print(f"cache is {age_h:.1f}h old (< {args.max_age_hours}h); "
                          "use --force to re-fetch")
                    return 0
                print(f"WARNING: cache {cache} has an outdated or invalid format; re-fetching", file=sys.stderr)

    session = requests.Session()
    try:
        raw = fetch_value_history(session)
    except (requests.RequestException, RuntimeError, ValueError) as e:
        print(f"ERROR: {e}", file=sys.stderr)
        return 1

    dated = [p for p in raw if isinstance(p.get("date"), str) and p["date"]]
    latest = max((p["date"][:10] for p in dated), default=None)
    latest_points = [p for p in dated if p["date"][:10] == latest]
    incomplete_latest = (
        latest if latest_points and all(p.get("close") in (None, "") for p in latest_points) else None
    )
    rows = organize(raw)
    problems = validate(rows)
    if problems:
        print("VALIDATION PROBLEMS:", *problems[:10], sep="\n  ", file=sys.stderr)
        return 1
    for w in warnings(rows):
        print("WARNING:", w, file=sys.stderr)
    if incomplete_latest:
        print(f"WARNING: AH premium close is missing on {incomplete_latest}; using the latest complete observation", file=sys.stderr)
    write_outputs(rows, outdir, incomplete_latest)
    print("latest:", rows[-1])
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
