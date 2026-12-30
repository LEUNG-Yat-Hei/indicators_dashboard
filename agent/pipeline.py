"""Generate a dashboard commentary snapshot after market data updates."""

import json
import os
import sys
from datetime import datetime, timezone
from pathlib import Path

from dotenv import dotenv_values

from agent.market_context import build_market_context


ENV_FILE = Path(__file__).resolve().parent.parent / ".env"


def update_analysis(data_dir, *, datasets_valid=True):
    """Write an analysis snapshot after every update."""
    from update_all import atomic_write

    path = Path(data_dir) / "market_analysis.json"
    snapshot = {
        "version": 1,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "status": "error",
        "issue": None,
        "as_of_hsi_date": None,
        "session_quality": None,
        "source_dates": None,
        "analysis": None,
    }
    success = True
    if not datasets_valid:
        print("ERROR: market analysis skipped because market datasets are unavailable or invalid.", file=sys.stderr)
        snapshot["issue"] = "invalid_datasets"
        success = False
    if success:
        try:
            file_values = dotenv_values(ENV_FILE)
            model_name = (os.environ.get("MARKET_ANALYSIS_MODEL") or file_values.get("MARKET_ANALYSIS_MODEL") or "kimi-k3.1-pro").strip()
            base_url = (os.environ.get("MARKET_ANALYSIS_BASE_URL") or file_values.get("MARKET_ANALYSIS_BASE_URL") or "https://api.henjiu.com/v1").strip()
            api_key = (
                os.environ.get("MARKET_ANALYSIS_API_KEY") or os.environ.get("HENJIU_LLM_ROUTER_API_KEY")
                or file_values.get("MARKET_ANALYSIS_API_KEY") or file_values.get("HENJIU_LLM_ROUTER_API_KEY") or ""
            ).strip()
            if not model_name or not base_url or not api_key:
                print("ERROR: market analysis needs a model, API URL, and API key; see README.", file=sys.stderr)
                snapshot["issue"] = "missing_configuration"
                success = False
        except OSError as exc:
            print(f"ERROR: cannot read market analysis .env ({type(exc).__name__}).", file=sys.stderr)
            snapshot["issue"] = "missing_configuration"
            success = False

    if success:
        try:
            from langchain_openai import ChatOpenAI
            from agent.market_analysis import analyze_market

            context = build_market_context(data_dir)
            model = ChatOpenAI(model=model_name, base_url=base_url, api_key=api_key)
            result = analyze_market(model, context, tools=[])
            snapshot.update({
                "status": "ok",
                "as_of_hsi_date": context["as_of_hsi_date"],
                "session_quality": context["session_quality"],
                "source_dates": {
                    name: detail["latest_on_or_before_hsi_date"]
                    for name, detail in context["source_context"].items()
                },
                "analysis": result["analysis"],
            })
        except Exception as exc:
            # Provider errors can contain credentials or request data.
            print(f"ERROR: market analysis failed ({type(exc).__name__}); see configuration and provider status.", file=sys.stderr)
            snapshot.update(status="error", issue="analysis_failed")
            success = False

    atomic_write(path, (json.dumps(snapshot, ensure_ascii=False, indent=2, allow_nan=False) + "\n").encode())
    return success
