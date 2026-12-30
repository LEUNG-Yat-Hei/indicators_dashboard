import { readFile } from "node:fs/promises";
import path from "node:path";
// import { connection } from "next/server";
import { Suspense, type CSSProperties } from "react";
import PriceChart from "./price-chart";
import BreadthChart from "./breadth-chart";
import HsahpChart from "./hsahp-chart";
import VolatilityChart from "./volatility-chart";
import { parseBreadthData } from "./breadth-data";
import KpiTiles from "./kpi-tiles";
import { seriesColors } from "./series-colors";
import { alignHsahpData, parseHsahpData } from "./hsahp-data";
import { parseDailyData, parseIndicatorData, validateIndicatorPrices } from "./price-data";
import { alignVolatilityData, parseVolatilityData } from "./volatility-data";
import { describeSourceStatus, parseScrapeStatus, sourceLabels, type ScrapeStatus } from "./scrape-status";
import { parseMarketAnalysis, type MarketAnalysisSnapshot } from "./market-analysis";
import { formatAiText, sessionFlags } from "./dashboard-summary";
import { buildImplicationView, parseImplicationStudy, type ImplicationReading } from "./indicator-implications";
import { alertInk, classify, rateMarket, type ScaleId } from "./zones";

const numberFormat = new Intl.NumberFormat("zh-CN", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const volumeFormat = new Intl.NumberFormat("zh-CN");

async function loadImplicationStudy() {
  try {
    const content = await readFile(path.join(process.cwd(), "..", "config", "indicator_implications.json"), "utf8");
    const study = parseImplicationStudy(JSON.parse(content));
    if (!study) console.warn("指标含义配置无效，已隐藏说明");
    return study;
  } catch {
    console.warn("指标含义配置无法读取，已隐藏说明");
    return null;
  }
}

async function loadJson(filename: string): Promise<unknown> {
  return JSON.parse(await readFile(path.join(process.cwd(), "..", "data", filename), "utf8"));
}

async function loadDailyData() {
  return parseDailyData(await loadJson("hsi_20y_daily.json"));
}

async function loadIndicatorData() {
  return parseIndicatorData(await loadJson("hsi_indicators.json"));
}

async function loadBreadthData() {
  return parseBreadthData(await loadJson("hsi_breadth.json"));
}

async function loadHsahpData() {
  return parseHsahpData(await loadJson("hsahp.json"));
}

async function loadVolatilityData() {
  return parseVolatilityData(await loadJson("hsi_volatility.json"));
}

async function loadScrapeStatus(): Promise<{ status: ScrapeStatus | null; error: string | null }> {
  let content: string;
  try {
    content = await readFile(path.join(process.cwd(), "..", "data", "scrape_status.json"), "utf8");
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return { status: null, error: "尚无更新状态，请先运行数据更新。" };
    }
    throw error;
  }
  try {
    return { status: parseScrapeStatus(JSON.parse(content)), error: null };
  } catch (error) {
    console.error("Invalid scrape status:", error);
    return { status: null, error: "更新状态文件无效，请检查数据更新日志。" };
  }
}

async function loadMarketAnalysis(): Promise<{ snapshot: MarketAnalysisSnapshot | null; error: string | null }> {
  let content: string;
  try {
    content = await readFile(path.join(process.cwd(), "..", "data", "market_analysis.json"), "utf8");
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return { snapshot: null, error: "尚无 AI 分析记录。" };
    }
    throw error;
  }
  try {
    return { snapshot: parseMarketAnalysis(JSON.parse(content)), error: null };
  } catch (error) {
    console.error("Invalid market analysis:", error);
    return { snapshot: null, error: "AI 分析记录无效，请检查更新日志。" };
  }
}

function displayDate(date: string) {
  return date;
}

function displayTimestamp(value: string) {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Hong_Kong", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hour12: false,
  }).format(new Date(value));
}

function signed(value: number) {
  return `${value > 0 ? "+" : ""}${numberFormat.format(value)}`;
}

function zoneInk(scale: ScaleId, value: number | null, fallback: string) {
  return alertInk(scale, value, fallback);
}

export default function Home() {
  return (
    <Suspense fallback={<main className="dashboard">正在加载历史数据…</main>}>
      <Dashboard />
    </Suspense>
  );
}

async function Dashboard() {
  // await connection();
  const [records, indicatorRecords, breadthRecords, hsahpRecords, volatilityRecords, scrapeStatus, marketAnalysis, implicationStudy] = await Promise.all([loadDailyData(), loadIndicatorData(), loadBreadthData(), loadHsahpData(), loadVolatilityData(), loadScrapeStatus(), loadMarketAnalysis(), loadImplicationStudy()]);
  validateIndicatorPrices(records, indicatorRecords);
  const indicatorsByDate = new Map(indicatorRecords.map((record) => [record.date, record]));
  const latestIndicator = indicatorRecords[indicatorRecords.length - 1];
  const latestBreadth = breadthRecords[breadthRecords.length - 1];
  const latestHsahp = hsahpRecords[hsahpRecords.length - 1];
  const latestVolatility = volatilityRecords[volatilityRecords.length - 1];
  const latest = records[records.length - 1];
  const observationDates = {
    price: latest.date, technical: latestIndicator.date, breadth: latestBreadth.date,
    ah_premium: latestHsahp.date, volatility: latestVolatility.date,
  };
  const previous = records.at(-2);
  const session = sessionFlags(marketAnalysis.snapshot, latest.date, previous?.date ?? null);
  const analysisOlderThanUpdate = !!marketAnalysis.snapshot && !!scrapeStatus.status &&
    Date.parse(marketAnalysis.snapshot.generated_at) < Date.parse(scrapeStatus.status.started_at);
  const statusWarning = !session.verified || session.provisional || session.missing.length > 0 ||
    analysisOlderThanUpdate || !!scrapeStatus.error || !scrapeStatus.status ||
    (Object.keys(observationDates) as (keyof typeof observationDates)[]).some((key) => {
      const entry = scrapeStatus.status!.sources[key];
      return entry.state !== "ok" || entry.data_as_of !== observationDates[key];
    });
  const change = previous ? latest.close - previous.close : null;
  const changePercent = previous && previous.close !== 0 && change !== null ? (change / previous.close) * 100 : null;
  const changeClass = change === null || change === 0 ? "" : change > 0 ? "positive" : "negative";
  const changeDirection = change === null || change === 0 ? "" : change > 0 ? "▲ " : "▼ ";
  const recentBreadth = breadthRecords.slice(-60);
  const recentIndicators = indicatorRecords.slice(-60);
  const previousBreadthDate = breadthRecords.at(-2)?.date ?? null;
  const previousIndicatorDate = indicatorRecords.at(-2)?.date ?? null;
  const kpis = [
    { id: "breadth20", label: "市场宽度 · 20 日 WMA", date: latestBreadth.date, previousDate: previousBreadthDate, value: latestBreadth.breadth20, history: recentBreadth.map((record) => record.breadth20), color: seriesColors.breadth20, valueColor: zoneInk("breadth", latestBreadth.breadth20, seriesColors.breadth20), reference: 50, unit: "%", distanceUnit: "百分点", scale: [0, 100] },
    { id: "breadth50", label: "市场宽度 · 50 日 WMA", date: latestBreadth.date, previousDate: previousBreadthDate, value: latestBreadth.breadth50, history: recentBreadth.map((record) => record.breadth50), color: seriesColors.breadth50, valueColor: zoneInk("breadth", latestBreadth.breadth50, seriesColors.breadth50), reference: 50, unit: "%", distanceUnit: "百分点", scale: [0, 100] },
    { id: "breadth200", label: "市场宽度 · 200 日 WMA", date: latestBreadth.date, previousDate: previousBreadthDate, value: latestBreadth.breadth200, history: recentBreadth.map((record) => record.breadth200), color: seriesColors.breadth200, valueColor: zoneInk("breadth", latestBreadth.breadth200, seriesColors.breadth200), reference: 50, unit: "%", distanceUnit: "百分点", scale: [0, 100] },
    { id: "rsi14", label: "RSI · 14 期", date: latestIndicator.date, previousDate: previousIndicatorDate, value: latestIndicator.rsi14, history: recentIndicators.map((record) => record.rsi14), color: seriesColors.rsi14, valueColor: zoneInk("rsi", latestIndicator.rsi14, seriesColors.rsi14), reference: 50, unit: "", distanceUnit: "点", scale: [0, 100] },
    { id: "bias120", label: "BIAS · 120 期", date: latestIndicator.date, previousDate: previousIndicatorDate, value: latestIndicator.bias120, history: recentIndicators.map((record) => record.bias120), color: seriesColors.bias120, valueColor: zoneInk("bias", latestIndicator.bias120, seriesColors.bias120), reference: 0, unit: "%", distanceUnit: "百分点", scale: [-20, 20] },
  ] satisfies Parameters<typeof KpiTiles>[0]["items"];
  const rating = rateMarket([
    { scale: "rsi", value: latestIndicator.rsi14 },
    { scale: "breadth", value: latestBreadth.breadth20 },
    { scale: "breadth", value: latestBreadth.breadth50 },
    { scale: "breadth", value: latestBreadth.breadth200 },
    { scale: "bias", value: latestIndicator.bias120 },
    { scale: "vhsi", value: latestVolatility.close },
  ]);
  const implicationReadings: ImplicationReading[] = indicatorRecords.slice(-3).map((record) => ({
    date: record.date, rsi7: record.rsi7, rsi14: record.rsi14, rsi30: record.rsi30, bias60: record.bias60, bias120: record.bias120,
  }));
  const implication = implicationStudy
    ? buildImplicationView(implicationStudy, implicationReadings, null, session.provisional && latestIndicator.date === latest.date)
    : null;
  const zoneReadings: { name: string; scale: ScaleId; value: number | null; unit: string }[] = [
    { name: "RSI14", scale: "rsi", value: latestIndicator.rsi14, unit: "" },
    { name: "宽度20", scale: "breadth", value: latestBreadth.breadth20, unit: "%" },
    { name: "宽度50", scale: "breadth", value: latestBreadth.breadth50, unit: "%" },
    { name: "宽度200", scale: "breadth", value: latestBreadth.breadth200, unit: "%" },
    { name: "BIAS120", scale: "bias", value: latestIndicator.bias120, unit: "%" },
    { name: "VHSI", scale: "vhsi", value: latestVolatility.close, unit: "" },
    { name: "AH", scale: "hsahp", value: latestHsahp.hsahp, unit: "" },
  ];

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand"><span className="brand-mark" aria-hidden="true" /><span>市场观察</span></div>
        <nav className="topbar-context" aria-label="页面导航">
          <a href="#instrument-title">市场</a><a href="#breadth-title">宽度</a>
          <a href="#trend-title">技术指标</a><a href="#volatility-title">波幅</a><a href="#hsahp-title">AH 溢价</a>
        </nav>
      </header>

      <main className="dashboard">
        <div className="page-heading">
          <div>
            <h1>市场总览</h1>
          </div>
          <div className="data-badge">历史数据 <span>／</span> 非实时行情</div>
        </div>

        <details className={`scrape-status${statusWarning ? " status-warning" : ""}`}>
          <summary><strong>数据状态：{statusWarning ? "需留意" : "更新完成"}</strong>
            {session.provisional && " · 最新价格分析时未收盘"}
            {session.missing.length > 0 && ` · 缺少预定交易日 ${session.missing.join("、")}`}
            {!session.verified && " · 交易日状态待核实"}
            {analysisOlderThanUpdate && " · 交易日检查早于最新更新"}
            <span> 查看详情</span></summary>
          {scrapeStatus.error ? <p>{scrapeStatus.error}</p> : scrapeStatus.status && <>
            <p>最近更新尝试：{displayTimestamp(scrapeStatus.status.started_at)}（香港时间）；页面显示构建时的记录。</p>
            <ul>{(Object.keys(sourceLabels) as (keyof typeof sourceLabels)[]).map((key) => {
              const entry = scrapeStatus.status!.sources[key];
              return <li key={key}>
                <strong>{sourceLabels[key]}</strong>：{describeSourceStatus(entry)}
                {entry.data_as_of && `；数据截至 ${entry.data_as_of}`}
                {entry.data_as_of && entry.data_as_of !== observationDates[key] &&
                  `（当前文件截至 ${observationDates[key]}，与状态记录不一致）`}
              </li>;
            })}</ul>
          </>}
        </details>

        <section className="instrument-card" aria-labelledby="instrument-title">
          <div className="instrument-main">
            <div><div className="section-kicker">HANG SENG INDEX <span> / </span> HSI</div><h2 id="instrument-title">恒生指数</h2><p>香港 · 指数 · 日线</p></div>
          </div>
          <div className="latest-price">
            <div><span>最新价格 <small>点</small></span><strong>{numberFormat.format(latest.close)}</strong></div>
            <div className="latest-change"><span>较上一条记录{previous && `（${previous.date}）`}</span><strong className={changeClass}>{change === null ? "—" : `${changeDirection}${signed(change)} 点`}</strong><small className={changeClass}>{changePercent === null ? "暂无可比较数据" : `${signed(changePercent)}%`}</small></div>
            <p>数据日期 <strong>{displayDate(latest.date)}</strong></p>
          </div>
          <div className="instrument-stats">
            <div><span>开盘</span><strong>{numberFormat.format(latest.open)}</strong></div>
            <div><span>当日最高</span><strong>{numberFormat.format(latest.high)}</strong></div>
            <div><span>当日最低</span><strong>{numberFormat.format(latest.low)}</strong></div>
            {latest.volume !== 0 && <div><span>成交量 <small>（原始数值）</small></span><strong>{volumeFormat.format(latest.volume)}</strong></div>}
          </div>
        </section>

        <KpiTiles items={kpis} />
        <p className="kpi-note">迷你走势：最近 60 条记录；变化相对该指标上一条记录，并非必然为上一交易日。刻度仅供参考，非买卖信号。</p>

        <section className="panel analysis-panel" aria-labelledby="analysis-title" style={{ "--zone-ink": rating.stance.ink, "--zone-chip-fill": rating.stance.chipFill, "--zone-chip-text": rating.stance.chipText } as CSSProperties}>
          <div className="analysis-heading">
            <h2 id="analysis-title">AI 市场摘要</h2>
            <span className="score-chip">{rating.stance.label}</span>
          </div>
          <div className="analysis-body">
          <p className="zone-readout">{zoneReadings.flatMap((item) => {
            if (item.value === null) return [];
            const zone = classify(item.scale, item.value);
            return [{ name: item.name, ink: alertInk(item.scale, item.value, "currentColor"), text: `${item.name} ${numberFormat.format(item.value)}${item.unit} ${zone.label}` }];
          }).map((item, index) => <span key={item.name}>{index > 0 && " · "}<b style={{ color: item.ink }}>{item.text}</b></span>)}</p>
          {marketAnalysis.error ? <p>{marketAnalysis.error}</p> : marketAnalysis.snapshot?.status === "disabled" ?
            <p>该次更新未生成 AI 分析。</p> : marketAnalysis.snapshot?.status === "error" ?
            <p>本次 AI 分析失败（{{
              invalid_setting: "启用设置无效", invalid_datasets: "数据不可用",
              missing_configuration: "缺少模型配置", analysis_failed: "分析未完成",
            }[marketAnalysis.snapshot.issue!]}），暂无可显示的结果；请检查更新日志。</p> :
            marketAnalysis.snapshot?.analysis && marketAnalysis.snapshot.session_quality && marketAnalysis.snapshot.source_dates && <>
              <p className="analysis-summary">{formatAiText(marketAnalysis.snapshot.analysis.executive_summary)}</p>
              <details><summary>查看完整分析与数据限制</summary>
                <p>分析生成：{displayTimestamp(marketAnalysis.snapshot.generated_at)}（香港时间）；恒指数据截至 {marketAnalysis.snapshot.as_of_hsi_date}。
                  {marketAnalysis.snapshot.as_of_hsi_date !== latest.date && ` 当前价格文件截至 ${latest.date}，与分析数据日期不同。`}</p>
                <p>指标日期：{(["technical", "breadth", "ah_premium", "volatility"] as const).map((key) => {
                  const day = marketAnalysis.snapshot!.source_dates![key];
                  return `${sourceLabels[key]} ${day ?? "暂无"}${day && day !== observationDates[key] ? `（当前文件 ${observationDates[key]}）` : ""}`;
                }).join("；")}。</p>
                <p>分析时最近已完成的预定交易日：{marketAnalysis.snapshot.session_quality.last_completed_session}；
                  最近五个已完成交易日中缺失：{marketAnalysis.snapshot.session_quality.missing_sessions.join("、") || "无"}；
                  未完成的价格观察：{marketAnalysis.snapshot.session_quality.provisional_price_dates.join("、") || "无"}；
                  半日市：{marketAnalysis.snapshot.session_quality.half_day_sessions.join("、") || "无"}。
                  交易日历可能不包含临时停市。</p>
                {([
                  ["支持证据", marketAnalysis.snapshot.analysis.supporting_evidence],
                  ["相反证据", marketAnalysis.snapshot.analysis.counter_evidence],
                  ["数据限制", marketAnalysis.snapshot.analysis.data_limitations],
                ] as const).map(([title, items]) => <div key={title}><h3>{title}</h3>
                  <ul>{items.map((item, index) => <li key={index}>{formatAiText(item)}</li>)}</ul></div>)}
              </details>
            </>}
          </div>
        </section>

        <section className="panel breadth-panel" aria-labelledby="breadth-title">
          <div className="breadth-heading">
            <div>
              <h2 id="breadth-title">恒指市场宽度</h2>
              <p>成份股收盘价高于指定加权移动平均线（WMA）的比例</p>
            </div>
            <div className="breadth-meta">
              <span className="breadth-date">宽度数据截至 {displayDate(latestBreadth.date)}{latestBreadth.date < latest.date ? "（早于价格数据）" : latestBreadth.date > latest.date ? "（价格数据较早）" : ""}</span>
            </div>
          </div>
          <BreadthChart
            data={breadthRecords.map((record) => [
              Date.parse(`${record.date}T00:00:00Z`), record.breadth20, record.breadth50, record.breadth200,
            ])}
            prices={records.flatMap((record) => record.date >= breadthRecords[0].date && record.date <= latestBreadth.date
              ? [[Date.parse(`${record.date}T00:00:00Z`), record.close] as [number, number]] : [])}
          />
          <p className="chart-note">衡量恒生指数成份股中，收盘价高于 20日 / 50日 / 200日加权移动平均线（WMA）的股票占比，用于判断大盘涨跌的“普遍程度”。</p>
          <details className="breadth-meaning">
            <summary>指标含义</summary>
            <ul>
              <li><strong>怎么看：</strong> 蓝绿折线代表不同周期的市场宽度比例（左轴），橙色实线代表恒生指数走势（右轴）。</li>
              <li><strong>核心含义：</strong> 比例越高，说明参与上涨的股票越多，市场整体越强势；若恒指上涨但宽度下降，说明仅靠少数权重股拉升，需警惕回调风险。</li>
              <li><strong>警戒区间：</strong> 30% 以下（绿色区）代表多数成份股处于弱势，市场可能处于超卖状态，存在反弹机会；85% 以上（黄色区）代表绝大多数股票已大幅上涨，市场可能过热（超买），需注意追高风险。</li>
            </ul>
          </details>
        </section>

        <section className="panel chart-panel" aria-labelledby="trend-title">
          <div className="panel-heading">
            <div><h2 id="trend-title">日收盘价与技术指标走势</h2><p>恒生指数 <span className="separator">/</span> 收盘价、RSI（Wilder）、MACD（12, 26, 9）及 BIAS；指标数值截至 {displayDate(latestIndicator.date)}</p></div>
          </div>
          <PriceChart
            data={records.map((record) => [Date.parse(`${record.date}T00:00:00Z`), record.close])}
            indicatorStart={Date.parse(`${indicatorRecords[0].date}T00:00:00Z`)}
            latest={latestIndicator}
            indicatorData={records.map((record) => {
              const indicator = indicatorsByDate.get(record.date);
              return {
                x: Date.parse(`${record.date}T00:00:00Z`),
                rsi7: indicator?.rsi7 ?? null, rsi14: indicator?.rsi14 ?? null, rsi30: indicator?.rsi30 ?? null,
                bias60: indicator?.bias60 ?? null, bias120: indicator?.bias120 ?? null,
                macd: indicator?.macd ?? null, macdSignal: indicator?.macdSignal ?? null, macdHist: indicator?.macdHist ?? null,
              };
            })}
            implicationZones={implication?.zones ?? []}
            implication={implication}
          />
          <div className="chart-footer"><span>价格数据共 {volumeFormat.format(records.length)} 条</span></div>
          <p className="chart-note">指标数据：{displayDate(indicatorRecords[0].date)} — {displayDate(latestIndicator.date)}。RSI 与 BIAS 只为警戒区间着色。RSI：70 以上过热（黄），30 以下超卖（绿）。BIAS：+10% 以上拉伸（黄），−10% 以下深低于趋势（绿）。有利与中性区间不填色。MACD = EMA(12) − EMA(26)，信号线为 MACD 的 EMA(9)，柱状为两者之差；指数移动平均以简单平均起算。柱状红色为正、绿色为负，并标出数值，不是买卖信号。MACD 不设警戒填色。缺少指标数据的日期不显示数值。</p>
        </section>

        <section className="panel chart-panel" aria-labelledby="volatility-title">
          <div className="panel-heading">
            <div><h2 id="volatility-title">恒指波幅指数</h2><p>恒生指数与恒指波幅指数（VHSI / ^HSIL）日线对比</p></div>
            <div className="hsahp-latest"><span>波幅数据截至 {displayDate(latestVolatility.date)}</span><strong style={{ color: zoneInk("vhsi", latestVolatility.close, seriesColors.volatility) }}>{numberFormat.format(latestVolatility.close)} 点</strong></div>
          </div>
          <VolatilityChart data={alignVolatilityData(records, volatilityRecords)} />
          <p className="chart-note">恒指波幅指数反映市场对未来约 30 日恒生指数波动率的预期。两条线画在同一图上：橙色为恒指收盘价，使用右侧点数刻度；蓝色为恒指波幅指数，使用左侧点数刻度。40 点以上为压力（绿），17 点以下为平静（红）。17–40 不填色。</p>
        </section>

        <section className="panel chart-panel" aria-labelledby="hsahp-title">
          <div className="panel-heading">
            <div><h2 id="hsahp-title">AH 股溢价指数</h2><p>恒生沪深港通中国 AH 股溢价指数（HSAHP）</p></div>
            <div className="hsahp-latest"><span>最新数据 · {displayDate(latestHsahp.date)}</span><strong style={{ color: zoneInk("hsahp", latestHsahp.hsahp, seriesColors.hsahp) }}>{numberFormat.format(latestHsahp.hsahp)} 点</strong></div>
          </div>
          <HsahpChart data={alignHsahpData(hsahpRecords, records.map((record) => record.date))} />
          <p className="chart-note">100 点代表平价，高于／低于 100 分别代表 A 股相对 H 股溢价／折价。只为警戒区间着色：150 以上或 115 以下为谨慎（黄）。</p>
        </section>
      </main>
    </div>
  );
}
