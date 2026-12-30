# Refreshing all market data

Run `uv run --locked python update_all.py` from the repository root to
update the HSI daily prices, calculate RSI, BIAS and MACD, and refresh breadth, AH
premium, and HSI volatility data. It requires an existing valid
`data/hsi_20y_daily.json`; for an initial download, first run
`uv run --locked python scraper/hsi_market_price.py`. The breadth and AH
premium caches are bypassed. If a source fails, the runner reports the problem
and retains its last validated dataset. It exits with an error if no usable
dataset is available, or if cached indicators no longer match prices.

The runner writes `data/scrape_status.json` separately from the datasets,
including the attempt time, each source's status and its latest observation
date. When a latest observation is incomplete, the update uses validated data
without filling the missing date with an older value. The
dashboard shows the update status and observation dates. Individual scraper
commands do not update this status file; use the runner for dashboard updates.
The scheduled workflow uses the same runner and publishes its status with the
datasets. The static dashboard displays the status from its last build.

## AI commentary in the dashboard

The runner automatically generates `data/market_analysis.json` after updating
the datasets. Add your API key to the repository-root `.env` file:

```dotenv
HENJIU_LLM_ROUTER_API_KEY=your_api_key
```

`MARKET_ANALYSIS_API_KEY` is also supported. Do not commit the `.env` file.
The defaults are model `kimi-k3.1-pro` and API URL
`https://api.henjiu.com/v1`; optionally override them with
`MARKET_ANALYSIS_MODEL` and `MARKET_ANALYSIS_BASE_URL` in `.env` or the
environment. Environment variables take precedence over `.env`, including
for either API-key name.

For GitHub Actions, add `MARKET_ANALYSIS_API_KEY` as an Actions secret;
the local `.env` is not available on the runner. Optional repository variables
`MARKET_ANALYSIS_MODEL` and `MARKET_ANALYSIS_BASE_URL` override the defaults.
Each analysis transmits the market context to the configured provider; review
its terms and data handling. No web search or FMP tools are used by the pipeline.

On success the snapshot contains the AI commentary, generation time, source
dates and session-quality warnings. The dashboard renders the snapshot at
build time, not live. It clearly identifies provisional and missing sessions
and data dates; AI statements and numbers are not automatically verified and
should be checked against the source datasets. The page derives its zone
reading from the same thresholds as the chart bands; amber marks caution or
data quality and is not a direction. Number validation and the commentary
cache are not implemented, and the pipeline does not publish an AI-generated
score.

If analysis fails or required datasets are invalid, the runner
writes an error snapshot, logs the error type without provider details, and
exits unsuccessfully rather than showing an earlier result as new. A failed
scheduled workflow does not deploy this snapshot: the previously deployed
static page remains visible with its original generation time.

# HSI Volatility Index data

Run `uv run --locked python scraper/scrape_hsi_volatility.py` to download
available daily `^HSIL` history from Yahoo Finance to
`data/hsi_volatility.json`. Use `--period 1y` for a shorter history or
`--outdir PATH` to choose another output directory. Each run replaces the
file with the requested history after validation. The scheduled dashboard
update downloads the full available history.

The JSON contains source and as-of metadata plus daily OHLC and volume records.
Index values are in points. Yahoo Finance data may be delayed, and the latest
daily observation can be provisional during trading. Check source licensing
before redistribution or commercial use.

## Preparing AI market context

The final cell of `agent/testing.ipynb` prepares `market_context` and its JSON
form, `market_context_json`, from the locally saved HSI price, technical,
breadth, AH premium and volatility datasets. Run the existing scrapers first
when fresh data is needed. It includes the latest five HSI trading sessions,
newest first, prior-close price changes, source dates and missing values.
Values from older sources are explicitly dated, not forward-filled. The
context reports missing scheduled HKEX sessions, half-days, and provisional
price observations, with a ten-minute closing-auction buffer. If an observation spans multiple scheduled sessions,
its move is labelled separately instead of presented as a daily change.
The `exchange_calendars` schedule may not reflect unscheduled closures.
The context describes a preference for recent sessions; it does not calculate
a rating, call a model or transmit data.

Run the next notebook cell after preparing the context and initializing
`model` to send that context to the configured model provider for an
assessment of current conditions as of the latest HSI data date. The tool-capable model may also send search
queries to DuckDuckGo and requests to Financial Modeling Prep (FMP); FMP tools
require `FMP_API_KEY`. Review provider terms and data before running. For
notebooks, use `await aanalyze_market(model, market_context)`; synchronous
Python callers may use `analyze_market(model, market_context)`. Pass `tools=[]`
to either function to disable external tools. The LangChain prompt and response schema are in
`agent/market_analysis.py`. The response contains a Chinese summary,
supporting and counter evidence, and data limitations, but no rating. It is
unvalidated model commentary, not investment advice; check the underlying
data independently.