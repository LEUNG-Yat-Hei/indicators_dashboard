"use client";

import type { CSSProperties } from "react";
import type { ImplicationHorizon, ImplicationView } from "./indicator-implications";
import { implicationHorizons } from "./indicator-implications";
import { zoneColors } from "./zones";

function rateText(percent: number | null) {
  if (percent === null) return "—";
  const tenths = Math.round(percent * 10);
  return `${tenths % 10 === 0 ? tenths / 10 : (tenths / 10).toFixed(1)}%`;
}

export default function ImplicationPanel({ view, familyId }: { view: ImplicationView; familyId: string }) {
  const family = view.families.find((item) => item.id === familyId);
  if (!family) return null;
  const rows = family.groups.flatMap((group) => group.signals.filter((signal) => signal.primary));

  return (
    <section className="implication" aria-label={family.heading}>
      <p className="implication-strip" style={{ "--implication-accent": zoneColors[family.accent].ink } as CSSProperties} aria-live="polite">
        <span>{family.text}</span>
      </p>
      <details className="implication-disclosure">
        <summary>指标含义与历史表现</summary>
        <div className="implication-body">
          {familyId === "rsi" && (
            <ul className="implication-zones">
              <li><strong>过热区（{">"}70，黄色带）：</strong> 说明短期涨得太急，市场偏热。注意： 这只是“别盲目追高”的提醒，在强牛市中 RSI 可以长期维持在 70 以上，不代表要立刻卖出。</li>
              <li><strong>超卖区（{"<"}30，绿色带）：</strong> 说明短期跌得太狠，市场情绪过度悲观，通常更有机会迎来技术性反弹。</li>
            </ul>
          )}
          <p className="implication-definition">{family.definition}</p>
          <p className="implication-now">{family.statusTag}</p>
          <table className="implication-table">
            <caption>各期限向预期方向的事件百分比。超卖的预期方向是其后收盘高于触发日，超买的预期方向是其后收盘低于触发日。</caption>
            <thead>
              <tr>
                <th scope="col">信号</th>
                <th scope="col">N</th>
                {implicationHorizons.map((horizon) => <th key={horizon} scope="col">{horizon} 日</th>)}
              </tr>
            </thead>
            <tbody>
              {rows.map((signal) => (
                <tr key={signal.id}>
                  <th scope="row" className={signal.current ? "implication-current" : undefined} style={signal.current ? { background: zoneColors[signal.zone].pale } : undefined}>{signal.name}</th>
                  <td data-label="N">{signal.events}</td>
                  {implicationHorizons.map((horizon: ImplicationHorizon) => {
                    const percent = signal.success[horizon];
                    const tone = percent !== null && percent > 66 && signal.events >= 10 ? "rate-high" : percent === null ? "" : "rate-muted";
                    return <td key={horizon} data-label={`${horizon} 日`} className={tone}>{rateText(percent)}</td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="implication-legend">表内绿色只表示 N≥10 且该格高于 66%，沿用研究文档的标记，与页面的红涨绿跌不是同一套颜色。N&lt;10 不着绿色。其余格子为浅灰。</p>
          <p>{view.footnote}</p>
          <p>{view.summary}</p>
        </div>
      </details>
    </section>
  );
}
