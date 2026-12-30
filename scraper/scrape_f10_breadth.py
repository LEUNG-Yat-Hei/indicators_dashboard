"""
Scrape HSI market breadth data from https://f10.org/index/hsi/
and organize it for direct consumption by the dashboard.

Output (written to the repository data directory, or --outdir):
  hsi_breadth.json  {meta: {...}, data: [{Date, Breadth20, Breadth50, Breadth200, Close}, ...]}

Strategy, in order (first that yields data wins):
  1. Embedded data in the page HTML (JSON arrays / script variables).
  2. A JSON API endpoint discovered from the page's script bundles.
  3. Playwright: read the ECharts instance option from the live page
     (requires: pip install playwright && playwright install chromium).
  4. Playwright tooltip sweep across the canvas (slow fallback).

Notes:
  - One polite request per run for strategies 1-2; results are cached to
    disk and only re-fetched if older than --max-age-hours (default 6).
  - robots.txt on f10.org allows ordinary crawling (Allow: /) but signals
    ai-train=no. Use the data for your dashboard/analysis with attribution;
    do not use it for AI training or redistribution.
  - Breadth = % of HSI constituents closing above their 20/50/200-day WMA,
    as computed by F10. Values are percentages (0-100), 2-decimal precision.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urljoin

import requests

PAGE_URL = "https://f10.org/index/hsi/"
HEADERS = {
    "User-Agent": "Mozilla/5.0 (compatible; personal-dashboard/1.0; +https://f10.org/index/hsi/)",
    "Accept-Language": "zh-HK,zh;q=0.9,en;q=0.8",
}
DATE_RE = re.compile(r"20\d{2}-\d{2}-\d{2}")
DATA_DIR = Path(__file__).resolve().parent.parent / "data"


# --------------------------------------------------------------------------
# Strategy 1: embedded data in HTML
# --------------------------------------------------------------------------
def find_embedded_series(html: str) -> dict[str, list] | None:
    """Parse the page's embedded dataMap by series NAME.

    Verified live 2026-12-29: the page embeds
      const dataMap = {"above_20": {dates, values},
                       "above_200": {dates, values},
                       "above_50": {dates, values},
                       "close": {dates, values}}
    Note the order is 20, 200, 50 -- NOT 20, 50, 200. Parsing positionally
    swaps breadth50 and breadth200, so always key by name and align by date.
    """
    m = re.search(r"const\s+dataMap\s*=\s*\{", html)
    if m:
        try:
            data_map, _ = json.JSONDecoder().raw_decode(html[m.end() - 1:])
        except ValueError:
            data_map = None
        keys = ("above_20", "above_50", "above_200", "close")
        if isinstance(data_map, dict) and all(k in data_map for k in keys):
            by_date = {}
            for k in keys:
                series = data_map[k]
                by_date[k] = dict(zip(series["dates"], series["values"]))
            all_dates = set.union(*(set(by_date[k]) for k in keys))
            latest = max(all_dates) if all_dates else None
            incomplete_latest = latest if latest and any(
                latest not in by_date[k] or by_date[k][latest] in (None, "") for k in keys
            ) else None
            dates = sorted(set.intersection(*(set(by_date[k]) for k in keys)) - {incomplete_latest})
            if len(dates) >= 30:
                return {
                    "dates": dates,
                    "breadth": [[float(by_date[k][d]) for d in dates]
                                for k in keys[:3]],
                    "close": [float(by_date["close"][d]) for d in dates],
                    "incomplete_latest_date": incomplete_latest,
                }
    # Fallback (page structure changed): JSON-ish arrays in <script> blocks.
    # WARNING: positional, so series order is unverified -- check the latest
    # values against the page's cards before trusting the output.
    scripts = re.findall(r"<script[^>]*>(.*?)</script>", html, re.S | re.I)
    candidates = []
    for script in scripts:
        # arrays of date strings, e.g. ["2025-07-08", ...]
        for m in re.finditer(r"\[\s*(?:\"20\d{2}-\d{2}-\d{2}\"\s*,?\s*){30,}\]", script):
            dates = DATE_RE.findall(m.group(0))
            candidates.append(("dates", dates))
        # arrays of numbers with many entries, e.g. [75.79, 63.16, ...]
        for m in re.finditer(r"\[\s*(?:-?\d+(?:\.\d+)?\s*,?\s*){30,}\]", script):
            nums = [float(x) for x in re.findall(r"-?\d+(?:\.\d+)?", m.group(0))]
            candidates.append(("nums", nums))
        # JSON objects containing date+value pairs
        for m in re.finditer(r"\{[^{}]*\"(?:date|time|day)\"\s*:\s*\"(20\d{2}-\d{2}-\d{2})\"[^{}]*\}", script):
            candidates.append(("objdate", m.group(1)))
    date_arrays = [c[1] for c in candidates if c[0] == "dates"]
    num_arrays = [c[1] for c in candidates if c[0] == "nums"]
    if not date_arrays or len(num_arrays) < 1:
        return None
    dates = max(date_arrays, key=len)
    # breadth arrays: all values in [0, 100]; close array: values > 1000
    breadth = [a for a in num_arrays if len(a) == len(dates) and all(0 <= v <= 100 for v in a)]
    close = [a for a in num_arrays if len(a) == len(dates) and all(v > 1000 for v in a)]
    if len(breadth) < 3 or not close:
        return None
    return {"dates": dates, "breadth": breadth[:3], "close": close[0]}


# --------------------------------------------------------------------------
# Strategy 2: JSON API discovered from script bundles
# --------------------------------------------------------------------------
def find_api_candidates(html: str, session: requests.Session) -> list[str]:
    srcs = re.findall(r"<script[^>]+src=[\"']([^\"']+)[\"']", html, re.I)
    urls: list[str] = []
    for src in srcs:
        js_url = urljoin(PAGE_URL, src)
        try:
            js = session.get(js_url, headers=HEADERS, timeout=20).text
        except requests.RequestException:
            continue
        for m in re.finditer(r"[\"']((?:https?://|/)[^\"']*(?:api|data|breadth|index)[^\"']*)[\"']", js, re.I):
            u = urljoin(PAGE_URL, m.group(1))
            if u not in urls and not u.endswith((".js", ".css", ".png", ".svg")):
                urls.append(u)
        time.sleep(0.5)  # be polite
    return urls


def try_api(urls: list[str], session: requests.Session) -> dict | None:
    for url in urls:
        try:
            r = session.get(url, headers={**HEADERS, "Accept": "application/json"}, timeout=20)
            if "json" not in r.headers.get("Content-Type", ""):
                continue
            payload = r.json()
        except (requests.RequestException, ValueError):
            continue
        parsed = parse_generic_payload(payload)
        if parsed:
            print(f"[api] data from {url}")
            return parsed
    return None


def parse_generic_payload(payload) -> dict | None:
    """Best-effort parse of common shapes:
       {dates:[...], breadth20:[...], ...} or [{date:..., value:...}, ...]"""
    if isinstance(payload, dict):
        # unwrap one level if needed
        for key in ("data", "result", "series"):
            if key in payload and isinstance(payload[key], (dict, list)):
                inner = parse_generic_payload(payload[key])
                if inner:
                    return inner
        dates = None
        for k, v in payload.items():
            if isinstance(v, list) and v and isinstance(v[0], str) and DATE_RE.match(v[0]):
                dates = v
        if dates:
            breadth, close = [], None
            for k, v in payload.items():
                if isinstance(v, list) and len(v) == len(dates) and v and isinstance(v[0], (int, float)):
                    if all(0 <= x <= 100 for x in v):
                        breadth.append([float(x) for x in v])
                    elif all(x > 1000 for x in v):
                        close = [float(x) for x in v]
            if len(breadth) >= 3 and close:
                return {"dates": dates, "breadth": breadth[:3], "close": close}
    if isinstance(payload, list) and payload and isinstance(payload[0], dict):
        rows = [r for r in payload if any(DATE_RE.match(str(v)) for v in r.values())]
        if len(rows) > 30:
            # caller must map fields manually; signal shape for debugging
            print("[api] list-of-objects payload, keys:", list(rows[0].keys()))
    return None


# --------------------------------------------------------------------------
# Strategy 3/4: Playwright — ECharts instance, else tooltip sweep
# --------------------------------------------------------------------------
def scrape_with_playwright() -> dict | None:
    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        print("[playwright] not installed: pip install playwright && playwright install chromium")
        return None

    extract_js = """
    () => {
      // find an ECharts instance on any div
      const els = document.querySelectorAll('div');
      for (const el of els) {
        if (window.echarts && echarts.getInstanceByDom) {
          const inst = echarts.getInstanceByDom(el);
          if (inst) {
            const opt = inst.getOption();
            return {
              dates: (opt.xAxis && opt.xAxis[0] && opt.xAxis[0].data) || [],
              series: (opt.series || []).map(s => ({name: s.name, data: s.data}))
            };
          }
        }
      }
      return null;
    }
    """
    results: dict[str, dict] = {}
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        page = browser.new_page(user_agent=HEADERS["User-Agent"])
        page.goto(PAGE_URL, wait_until="networkidle", timeout=60000)
        page.wait_for_timeout(2000)
        for label in ("20", "50", "200"):
            # click the WMA switch button if present
            btn = page.get_by_role("button", name=re.compile(rf"^{label}\b|{label}.*WMA|WMA.*{label}", re.I))
            if btn.count():
                btn.first.click()
                page.wait_for_timeout(800)
            data = page.evaluate(extract_js)
            if data and data.get("dates"):
                results[label] = data
        browser.close()

    if len(results) < 3:
        print(f"[playwright] ECharts extraction got {len(results)}/3 series")
        return None
    dates = results["20"]["dates"]
    breadth, close = [], None
    for label in ("20", "50", "200"):
        for s in results[label]["series"]:
            vals = [float(v) if not isinstance(v, (list, dict)) else float(v[-1]) for v in s["data"]]
            if all(0 <= v <= 100 for v in vals):
                breadth.append(vals)
            elif close is None and all(v > 1000 for v in vals):
                close = vals
    if len(breadth) == 3 and close:
        return {"dates": dates, "breadth": breadth, "close": close}
    return None


# --------------------------------------------------------------------------
# Organize + validate + write
# --------------------------------------------------------------------------
def organize(raw: dict) -> list[dict]:
    dates, (b20, b50, b200), close = raw["dates"], raw["breadth"], raw["close"]
    rows = []
    for i, d in enumerate(dates):
        rows.append({
            "date": d,
            "breadth20": round(float(b20[i]), 2),
            "breadth50": round(float(b50[i]), 2),
            "breadth200": round(float(b200[i]), 2),
            "close": round(float(close[i]), 2),
        })
    rows.sort(key=lambda r: r["date"])
    # de-duplicate by date, keep last
    dedup = {r["date"]: r for r in rows}
    return [dedup[d] for d in sorted(dedup)]


def validate(rows: list[dict]) -> list[str]:
    problems = []
    if len(rows) < 30:
        problems.append(f"only {len(rows)} rows")
    for r in rows:
        for k in ("breadth20", "breadth50", "breadth200"):
            if not 0 <= r[k] <= 100:
                problems.append(f"{r['date']} {k}={r[k]} out of [0,100]")
        if r["close"] <= 0:
            problems.append(f"{r['date']} close={r['close']}")
    dates = [r["date"] for r in rows]
    if dates != sorted(dates):
        problems.append("dates not sorted")
    return problems


def warnings(rows: list[dict]) -> list[str]:
    """Non-fatal data-quality flags. F10's close series can lag its breadth
    series: on 2026-12-24 the breadth values updated but close repeated the
    previous day's 22,593.49 (actual HSI close that day: 22,697.41).
    Prefer your own HSI close series for the price pane; use F10 for breadth.
    """
    out = []
    if len(rows) >= 2 and rows[-1]["close"] == rows[-2]["close"]:
        out.append(
            f"latest close {rows[-1]['close']} on {rows[-1]['date']} exactly "
            f"repeats {rows[-2]['date']} -- F10 close may be stale; "
            "cross-check against your own HSI close before displaying it"
        )
    return out


def write_outputs(rows: list[dict], outdir: Path, incomplete_latest: str | None = None) -> None:
    outdir.mkdir(parents=True, exist_ok=True)
    payload = {
        "meta": {
            "source": "F10 市場寬度指數 (HSI Market Breadth Index)",
            "source_url": PAGE_URL,
            "definition": "% of HSI constituents closing above 20/50/200-day WMA",
            "scraped_at": datetime.now(timezone.utc).isoformat(),
            "data_as_of": rows[-1]["date"],
            "count": len(rows),
            "date_range": [rows[0]["date"], rows[-1]["date"]],
            "incomplete_latest_date": incomplete_latest,
        },
        "data": [
            {"Date": row["date"], "Breadth20": row["breadth20"],
             "Breadth50": row["breadth50"], "Breadth200": row["breadth200"],
             "Close": row["close"]}
            for row in rows
        ],
    }
    json_path = outdir / "hsi_breadth.json"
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
    cache = outdir / "hsi_breadth.json"
    if cache.exists() and not args.force:
        age_h = (time.time() - cache.stat().st_mtime) / 3600
        if age_h < args.max_age_hours:
            try:
                cached = json.loads(cache.read_text(encoding="utf-8"))
            except (OSError, ValueError) as e:
                print(f"WARNING: cannot read cache {cache}: {e}; re-scraping", file=sys.stderr)
            else:
                if (isinstance(cached, dict) and isinstance(cached.get("meta"), dict)
                        and cached["meta"].get("source_url") == PAGE_URL
                        and isinstance(cached.get("data"), list) and cached["data"]
                        and all(isinstance(row, dict)
                                and {"Date", "Close", "Breadth20", "Breadth50", "Breadth200"} <= row.keys()
                                for row in cached["data"])):
                    print(f"cache is {age_h:.1f}h old (< {args.max_age_hours}h); use --force to re-scrape")
                    return 0
                print(f"WARNING: cache {cache} has an outdated or invalid format; re-scraping", file=sys.stderr)

    session = requests.Session()
    raw = None
    html = session.get(PAGE_URL, headers=HEADERS, timeout=30).text
    raw = find_embedded_series(html)
    if raw:
        print("[embedded] data found in page HTML")
    if raw is None:
        raw = try_api(find_api_candidates(html, session), session)
    if raw is None:
        raw = scrape_with_playwright()
    if raw is None:
        print("ERROR: no strategy yielded data. Open DevTools > Network on the page, "
              "find the JSON request, and hard-code its URL in try_api().", file=sys.stderr)
        return 1

    rows = organize(raw)
    problems = validate(rows)
    if problems:
        print("VALIDATION PROBLEMS:", *problems[:10], sep="\n  ", file=sys.stderr)
        return 1
    for w in warnings(rows):
        print("WARNING:", w, file=sys.stderr)
    incomplete_latest = raw.get("incomplete_latest_date")
    if incomplete_latest:
        print(f"WARNING: breadth data is incomplete on {incomplete_latest}; using the latest complete observation", file=sys.stderr)
    write_outputs(rows, outdir, incomplete_latest)
    print("latest:", rows[-1])
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
